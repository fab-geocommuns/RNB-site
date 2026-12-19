// Client HTTP pour l'API RNB-coeur.
// Centralise : base URL, `?from=site`, sérialisation JSON, token, parsing de la
// réponse et transformation des erreurs en messages lisibles.
// Utilisable côté serveur comme côté client ; côté composant authentifié,
// passer par le hook `useRnbApi()` qui passe par le relais du site.

import { UNEXPECTED_ERROR_MESSAGE } from '@/utils/actionResult';
import { RELAY_BASE_PATH } from '@/utils/apiRelay';

type QueryValue = string | number | boolean | null | undefined;

export type RnbApiRequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  // Sérialisé en JSON, sauf FormData qui part tel quel (multipart).
  body?: unknown;
  query?: Record<string, QueryValue>;
  token?: string | null;
  // `NEXT_PUBLIC_API_BASE` by default, the site relay for a signed-in browser
  baseUrl?: string;
  headers?: HeadersInit;
  signal?: AbortSignal;
  cache?: RequestCache;
  // Cache des fetch côté serveur (ex. `{ revalidate: 300 }`).
  next?: NextFetchRequestConfig;
};

export class RnbApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly data: unknown = null,
  ) {
    super(message);
    this.name = 'RnbApiError';
  }
}

// The base may be relative (the site relay), hence no `new URL`.
function buildUrl({
  baseUrl,
  path,
  query,
}: {
  baseUrl: string;
  path: string;
  query?: Record<string, QueryValue>;
}) {
  const params = new URLSearchParams({ from: 'site' });
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== null && value !== undefined) {
      params.set(key, String(value));
    }
  }
  const relativePath = path.replace(/^\//, '');
  // Next answers a trailing slash with a redirection, the relay adds it back
  const urlPath =
    baseUrl === RELAY_BASE_PATH
      ? relativePath.replace(/\/$/, '')
      : relativePath;
  return `${baseUrl}/${urlPath}?${params}`;
}

export function rnbApiUrl(path: string, query?: Record<string, QueryValue>) {
  return buildUrl({
    baseUrl: process.env.NEXT_PUBLIC_API_BASE!,
    path,
    query,
  });
}

// `detail` de DRF, sinon « champ : erreur1, erreur2 » par ligne.
export function humanizeApiError(data: unknown): string {
  if (data && typeof data === 'object') {
    if ('detail' in data && typeof data.detail === 'string') {
      return data.detail;
    }
    const messages = Object.entries(data)
      .map(
        ([field, errors]) =>
          `${field} : ${Array.isArray(errors) ? errors.join(', ') : String(errors)}`,
      )
      .join('\n');
    if (messages) return messages;
  }
  // Réponse vide ou non JSON (page HTML d'un 502…) : rien d'affichable.
  return UNEXPECTED_ERROR_MESSAGE;
}

async function parseBody(response: Response): Promise<unknown> {
  if (response.status === 204) return null;
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export async function rnbApiRequest<T = unknown>(
  path: string,
  {
    method = 'GET',
    body,
    query,
    token,
    baseUrl = process.env.NEXT_PUBLIC_API_BASE!,
    headers,
    signal,
    cache,
    next,
  }: RnbApiRequestOptions = {},
): Promise<T> {
  const isFormData = body instanceof FormData;
  const finalHeaders = new Headers(headers);
  if (body !== undefined && !isFormData) {
    finalHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    finalHeaders.set('Authorization', `Token ${token}`);
  }

  const response = await fetch(buildUrl({ baseUrl, path, query }), {
    method,
    headers: finalHeaders,
    body:
      body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
    signal,
    cache,
    next,
  });

  const data = await parseBody(response);
  if (!response.ok) {
    throw new RnbApiError(response.status, humanizeApiError(data), data);
  }
  // Succès mais corps non JSON (page HTML d'un proxy…) : ce n'est pas la
  // réponse attendue de l'API.
  if (typeof data === 'string') {
    throw new RnbApiError(response.status, UNEXPECTED_ERROR_MESSAGE, data);
  }
  return data as T;
}

type BodylessOptions = Omit<
  RnbApiRequestOptions,
  'method' | 'body' | 'baseUrl'
>;

export const SESSION_EXPIRED_MESSAGE =
  'Votre session a expiré. Reconnectez-vous pour continuer.';

// 401 of an authenticated call: the API no longer accepts the session (expired,
// closed by a logout, a password change…). A 401 carrying an error code
// (`mfa_required`, `mfa_invalid`…) is an expected refusal of `/login/` or
// `/auth/mfa/*`, not a dead session.
export function isSessionExpiredError(error: unknown): error is RnbApiError {
  if (!(error instanceof RnbApiError) || error.status !== 401) return false;
  const { data } = error;
  return !(data && typeof data === 'object' && 'error' in data);
}

export type RnbApiClientOptions = Pick<
  RnbApiRequestOptions,
  'token' | 'baseUrl' | 'headers'
> & {
  // Given to authenticated clients only: called on a session 401 before the
  // error is thrown. May throw itself (`redirect()` on the server).
  onSessionExpired?: () => void;
};

function mergeHeaders({
  base,
  overrides,
}: {
  base?: HeadersInit;
  overrides?: HeadersInit;
}): Headers {
  const merged = new Headers(base);
  new Headers(overrides).forEach((value, name) => merged.set(name, value));
  return merged;
}

export function createRnbApi({
  onSessionExpired,
  ...defaults
}: RnbApiClientOptions = {}) {
  const request = async <T>(path: string, options: RnbApiRequestOptions) => {
    try {
      return await rnbApiRequest<T>(path, {
        ...options,
        baseUrl: defaults.baseUrl,
        // Un `token: undefined` passé à l'appel ne doit pas effacer celui du client.
        token: options.token ?? defaults.token,
        headers: mergeHeaders({
          base: defaults.headers,
          overrides: options.headers,
        }),
      });
    } catch (error) {
      if (onSessionExpired && isSessionExpiredError(error)) {
        onSessionExpired();
        throw new RnbApiError(401, SESSION_EXPIRED_MESSAGE, error.data);
      }
      throw error;
    }
  };

  return {
    get: <T>(path: string, options?: BodylessOptions) =>
      request<T>(path, { ...options, method: 'GET' }),
    post: <T>(path: string, body?: unknown, options?: BodylessOptions) =>
      request<T>(path, { ...options, method: 'POST', body }),
    put: <T>(path: string, body?: unknown, options?: BodylessOptions) =>
      request<T>(path, { ...options, method: 'PUT', body }),
    patch: <T>(path: string, body?: unknown, options?: BodylessOptions) =>
      request<T>(path, { ...options, method: 'PATCH', body }),
    delete: <T>(path: string, options?: BodylessOptions) =>
      request<T>(path, { ...options, method: 'DELETE' }),
  };
}

export type RnbApi = ReturnType<typeof createRnbApi>;

// Appels publics, sans authentification.
export const rnbApi = createRnbApi();
