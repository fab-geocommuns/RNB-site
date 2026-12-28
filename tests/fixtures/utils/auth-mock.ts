import { BrowserContext, Page } from '@playwright/test';
import { decode, encode } from 'next-auth/jwt';

const SECRET = process.env.NEXTAUTH_SECRET || 'test-secret-do-not-use-in-prod';

export type FakeUser = {
  username: string;
  // RNB-coeur user id, which next-auth keeps as `sub`
  userId?: string;
  // RNB-coeur session id, kept in the JWT only
  sessionId: string;
  // Last check of the API session (ms); 25 h ago makes the site check it again
  sessionCheckedAt?: number;
  groups?: string[];
  authProvider?: string;
};

// Session cookie of the site on http://localhost (cf. utils/sessionCookie.ts)
export const SESSION_COOKIE_NAME = 'rnb.session-token';

/** Username de la session injectée par défaut (cf. DEFAULT_USER). */
export const DEFAULT_USERNAME = 'e2e-tester';

const DEFAULT_USER: FakeUser = {
  username: DEFAULT_USERNAME,
  // Same id as the user of the mock server's login
  userId: '12',
  sessionId: 'session_de-test',
  groups: ['contributors'],
};

/**
 * Set a next-auth session cookie on the browser context so the test starts
 * already authenticated. Skips the entire login form / credentials-provider
 * flow.
 *
 * The Next.js process started by Playwright's webServer must use the same
 * NEXTAUTH_SECRET (set in playwright.config.ts).
 */
export async function signInAs(
  context: BrowserContext,
  user: Partial<FakeUser> = {},
) {
  const merged = { ...DEFAULT_USER, ...user };
  const token = await encode({
    token: {
      name: merged.username,
      sub: merged.userId,
      username: merged.username,
      sessionId: merged.sessionId,
      sessionCheckedAt: merged.sessionCheckedAt ?? Date.now(),
      groups: merged.groups,
      authProvider: merged.authProvider,
    },
    secret: SECRET,
    // next-auth default max-age is 30 days; we just need it valid for the
    // test run.
    maxAge: 60 * 60,
  });

  await context.addCookies([
    {
      name: SESSION_COOKIE_NAME,
      value: token,
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
      expires: Math.floor(Date.now() / 1000) + 60 * 60,
    },
  ]);
}

/** The user returns to the tab of `page`, which reads its session again. */
export const returnToTab = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

/**
 * Another account signs in from another tab, then the user returns to `page`:
 * its browser session becomes the one of that account, its content stays.
 * Call it once the session read of the page load is over.
 */
export async function switchAccountInAnotherTab(page: Page) {
  const username = 'autre-compte';
  await signInAs(page.context(), {
    username,
    userId: '13',
    sessionId: 'session_autre_compte',
  });
  const sessionRead = page.waitForResponse('**/api/auth/session');
  await returnToTab(page);
  const { username: readUsername } = await (await sessionRead).json();
  if (readUsername !== username) {
    throw new Error(`The page read the session of ${readUsername}`);
  }
}

/** Claims of the session JWT set in the browser, or null when signed out. */
export async function readSessionJwt(context: BrowserContext) {
  const cookie = (await context.cookies()).find(
    ({ name }) => name === SESSION_COOKIE_NAME,
  );
  return cookie ? decode({ token: cookie.value, secret: SECRET }) : null;
}
