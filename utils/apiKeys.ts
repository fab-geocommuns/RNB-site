// "Mes clés d'API": keys of the user, managed through the site relay.

export type ApiKey = {
  id: number;
  name: string;
  created_at: string;
  last_used_at: string | null;
};

// The clear key is returned once, at creation
export type CreatedApiKey = ApiKey & { key: string };

export enum ApiKeyEnvironment {
  Production = 'production',
  Sandbox = 'sandbox',
}

export const API_KEYS_ENDPOINT: Record<ApiKeyEnvironment, string> = {
  [ApiKeyEnvironment.Production]: '/auth/users/me/api_keys/',
  [ApiKeyEnvironment.Sandbox]: '/auth/users/me/sandbox_api_keys/',
};

export const API_KEYS_PAGE_PATH = '/mon-compte/cles-api';

// Why the user reviews the keys: both close the sessions and keep the keys
export enum KeysVerification {
  Mfa = 'double-authentification',
  Password = 'mot-de-passe',
}

export const parseKeysVerification = (
  value: unknown,
): KeysVerification | null =>
  Object.values(KeysVerification).find((v) => v === value) ?? null;

// Account whose password was reset, as in the reset link (user id in base64):
// another account signed in afterwards gets no review notice
export const KEYS_REVIEW_ACCOUNT_PARAM = 'compte';

export function keysReviewUrl({
  verification,
  redirect,
  account,
}: {
  verification: KeysVerification;
  redirect?: string;
  account?: string;
}): string {
  const query = new URLSearchParams({ verification });
  if (redirect) query.set('redirect', redirect);
  if (account) query.set(KEYS_REVIEW_ACCOUNT_PARAM, account);
  return `${API_KEYS_PAGE_PATH}?${query}`;
}
