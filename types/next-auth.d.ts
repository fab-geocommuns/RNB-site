import 'next-auth';

declare module 'next-auth' {
  interface Session {
    username?: string;
    groups?: string[];
    authProvider?: string;
    mfaSetupSuggested?: boolean;
  }

  interface User {
    // RNB-coeur session id, kept in the JWT only
    token: string;
    username: string;
    groups: string[];
    authProvider?: string;
    mfa_setup_suggested?: boolean;
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    sessionId?: string;
    // Last check of the API session (ms since epoch), cf. `authOptions.callbacks.jwt`
    sessionCheckedAt?: number;
    username?: string;
    groups?: string[];
    authProvider?: string;
    mfaSetupSuggested?: boolean;
  }
}
