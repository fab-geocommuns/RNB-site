// Relay of the site (`app/api/rnb/[...path]/route.ts`): the calls of a signed-in
// browser go through it, so the session id never reaches the browser.

export const RELAY_BASE_PATH = '/api/rnb';

// Account of the session a page shows, sent by `useRnbApi`. A login in another
// tab replaces the cookie before this page reads its session again: the relay
// then refuses the call rather than send it on behalf of the new account.
export const RELAY_ACCOUNT_HEADER = 'X-Site-Account';

// Header-safe whatever the username
export const relayAccountHeaderValue = (username: string | undefined) =>
  encodeURIComponent(username ?? '');

type RelayMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const RNB_ID = /^[0-9a-zA-Z]{4}-?[0-9a-zA-Z]{4}-?[0-9a-zA-Z]{4}$/;
const NUMERIC_ID = /^[0-9]+$/;
const EVENT_ID =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

type RelayedRoute = {
  methods: RelayMethod[];
  segments: (string | RegExp)[];
};

// Exactly the authenticated calls of the site. The MFA routes stay out: they
// authenticate with body credentials through the public client.
const RELAYED_ROUTES: RelayedRoute[] = [
  { methods: ['POST'], segments: ['buildings'] },
  { methods: ['PATCH'], segments: ['buildings', RNB_ID] },
  { methods: ['POST'], segments: ['buildings', 'merge'] },
  { methods: ['POST'], segments: ['buildings', RNB_ID, 'split'] },
  { methods: ['POST'], segments: ['reports'] },
  { methods: ['POST'], segments: ['reports', NUMERIC_ID, 'reply'] },
  {
    methods: ['PUT', 'DELETE'],
    segments: ['editions', EVENT_ID, 'annotations'],
  },
  { methods: ['POST'], segments: ['editions', EVENT_ID, 'rollback'] },
  { methods: ['PUT'], segments: ['notifications', 'preferences'] },
  { methods: ['POST'], segments: ['auth', 'users', 'me', 'api_keys'] },
  {
    methods: ['DELETE'],
    segments: ['auth', 'users', 'me', 'api_keys', NUMERIC_ID],
  },
  {
    methods: ['POST'],
    segments: ['auth', 'users', 'me', 'sandbox_api_keys'],
  },
  {
    methods: ['DELETE'],
    segments: ['auth', 'users', 'me', 'sandbox_api_keys', NUMERIC_ID],
  },
];

const segmentMatches = ({
  expected,
  actual,
}: {
  expected: string | RegExp;
  actual: string;
}) =>
  typeof expected === 'string' ? expected === actual : expected.test(actual);

/**
 * API path to call for a relayed request, rebuilt from the validated
 * segments, or null when the method and path are not relayed.
 */
export function relayedApiPath({
  method,
  segments,
}: {
  method: string;
  segments: string[];
}): string | null {
  const route = RELAYED_ROUTES.find(
    (candidate) =>
      (candidate.methods as string[]).includes(method) &&
      candidate.segments.length === segments.length &&
      candidate.segments.every((expected, i) =>
        segmentMatches({ expected, actual: segments[i] }),
      ),
  );
  if (!route) return null;
  return `/${segments.map(encodeURIComponent).join('/')}/`;
}

/**
 * True when the request comes from a page of the site: `Sec-Fetch-Site:
 * same-origin`, or, for a browser that does not send it, an `Origin` equal to
 * the site origin.
 */
export function isSameOriginRequest({
  secFetchSite,
  origin,
  siteOrigin,
}: {
  secFetchSite: string | null;
  origin: string | null;
  siteOrigin: string | null;
}): boolean {
  if (secFetchSite !== null) return secFetchSite === 'same-origin';
  return origin !== null && siteOrigin !== null && origin === siteOrigin;
}
