import CredentialsProvider from 'next-auth/providers/credentials';
import type { NextAuthOptions, User } from 'next-auth';
import { getServerSession } from 'next-auth';
import { cache } from 'react';
import * as Sentry from '@sentry/nextjs';
import { rnbApi, RnbApiError } from '@/utils/rnbApi';
import { mfaErrorOf } from '@/utils/mfa';
import { SECURE_COOKIES, SESSION_COOKIE_NAME } from '@/utils/sessionCookie';

const SESSION_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
// Every page render (root layout included) waits for the check, and the
// sign-out for the closing call: a slow API must not hold them
const SESSION_CHECK_TIMEOUT_MS = 3000;

const isSessionCheckDue = (checkedAt: number | undefined) =>
  checkedAt === undefined || Date.now() - checkedAt > SESSION_CHECK_INTERVAL_MS;

export enum ApiSessionState {
  Open = 'open',
  // Expired or closed elsewhere
  Closed = 'closed',
  // The API could not answer
  Unknown = 'unknown',
}

export async function checkApiSession(
  sessionId: string,
): Promise<ApiSessionState> {
  try {
    await rnbApi.get('/auth/session/', {
      token: sessionId,
      cache: 'no-store',
      signal: AbortSignal.timeout(SESSION_CHECK_TIMEOUT_MS),
    });
    return ApiSessionState.Open;
  } catch (error) {
    if (error instanceof RnbApiError && error.status === 401) {
      return ApiSessionState.Closed;
    }
    Sentry.captureException(error);
    return ApiSessionState.Unknown;
  }
}

async function closeApiSession(sessionId: string) {
  try {
    await rnbApi.post('/auth/logout/', undefined, {
      token: sessionId,
      signal: AbortSignal.timeout(SESSION_CHECK_TIMEOUT_MS),
    });
  } catch (error) {
    // Already expired or closed: nothing left to close
    if (error instanceof RnbApiError && error.status === 401) return;
    // The local sign-out goes on
    Sentry.captureException(error);
  }
}

export const authOptions = {
  useSecureCookies: SECURE_COOKIES,
  cookies: {
    sessionToken: {
      name: SESSION_COOKIE_NAME,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: SECURE_COOKIES,
      },
    },
  },
  callbacks: {
    jwt: async ({ token, user }) => {
      if (user) {
        token.sessionId = user.token;
        token.sessionCheckedAt = Date.now();
        token.username = user.username;
        token.groups = user.groups;
        token.authProvider = user.authProvider;
        token.mfaSetupSuggested = user.mfa_setup_suggested;
        return token;
      }

      // The API session slides only on authenticated calls, the next-auth one
      // on every visit: a daily call keeps the API session alive while the user
      // visits
      if (token.sessionId && isSessionCheckDue(token.sessionCheckedAt)) {
        const state = await checkApiSession(token.sessionId);
        // next-auth clears the cookie on a throw
        if (state === ApiSessionState.Closed) {
          throw new Error('The API closed the session');
        }
        if (state === ApiSessionState.Open) token.sessionCheckedAt = Date.now();
      }
      return token;
    },

    // The session id stays in the JWT: `/api/auth/session` never carries it
    session: async ({ session, token }) => {
      if (token?.sessionId) {
        session.username = token.username;
        session.groups = token.groups;
        session.authProvider = token.authProvider;
        session.mfaSetupSuggested = token.mfaSetupSuggested;
      }

      return session;
    },
  },
  events: {
    signOut: async ({ token }) => {
      if (token?.sessionId) await closeApiSession(token.sessionId);
    },
  },
  providers: [
    CredentialsProvider({
      id: 'credentials',
      name: 'Credentials',
      credentials: {
        username: { label: 'Username', type: 'text' },
        password: { label: 'Password', type: 'password' },
        otp: { label: 'Code', type: 'text' },
      },
      async authorize(credentials) {
        if (!credentials) {
          return null;
        }

        const { username, password, otp } = credentials;
        try {
          return await rnbApi.post<User>('/login/', {
            username,
            password,
            ...(otp ? { otp } : {}),
          });
        } catch (error) {
          // Thrown errors reach the login form as `signIn(...).error`
          const mfaError = mfaErrorOf(error);
          if (mfaError) {
            throw new Error(mfaError);
          }
          // Identifiants refusés par l'API (4xx) : cas attendu, pas une erreur
          // à logger. Une panne de l'API (5xx) doit en revanche remonter.
          if (!(error instanceof RnbApiError) || error.status >= 500) {
            console.error('Auth error:', error);
          }
          return null;
        }
      },
    }),
    CredentialsProvider({
      id: 'mfa-enrollment',
      name: 'MFA enrollment',
      credentials: {
        code: { type: 'text' },
      },
      async authorize(credentials) {
        if (!credentials?.code) {
          return null;
        }

        try {
          // One-time code returned by /auth/mfa/confirm/, the only proof of the password and the first code
          const user = await rnbApi.post<User>('/auth/pro_connect/exchange/', {
            code: credentials.code,
          });

          return { ...user, id: String(user.id) };
        } catch (error) {
          console.error('MFA enrollment exchange error:', error);
          return null;
        }
      },
    }),
    CredentialsProvider({
      id: 'proconnect',
      name: 'ProConnect',
      credentials: {
        code: { type: 'text' },
      },
      async authorize(credentials) {
        if (!credentials?.code) {
          return null;
        }

        try {
          // Server-side exchange of the one-time code: the session id never transits in a URL
          const user = await rnbApi.post<User>('/auth/pro_connect/exchange/', {
            code: credentials.code,
          });

          return { ...user, id: String(user.id), authProvider: 'proconnect' };
        } catch (error) {
          console.error('ProConnect exchange error:', error);
          return null;
        }
      },
    }),
  ],
  pages: {
    signIn: '/connexion',
  },
} satisfies NextAuthOptions;

// A server render reads the session in the root layout and in the page: its
// daily check, which the render cannot save in the cookie, runs once per request
export const auth = cache(() => getServerSession(authOptions));
