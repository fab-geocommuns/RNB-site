import { describe, expect, it } from 'vitest';
import { isSameOriginRequest, relayedApiPath } from './apiRelay';

const RNB_ID = 'ABCD1234EFGH';
const EVENT_ID = '0b9a3f8e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

const pathOf = (path: string) => path.split('/').filter(Boolean);

describe('relayedApiPath', () => {
  it.each([
    ['POST', '/buildings/'],
    ['PATCH', `/buildings/${RNB_ID}/`],
    ['PATCH', '/buildings/ABCD-1234-EFGH/'],
    ['POST', '/buildings/merge/'],
    ['POST', `/buildings/${RNB_ID}/split/`],
    ['POST', '/reports/'],
    ['POST', '/reports/42/reply/'],
    ['PUT', `/editions/${EVENT_ID}/annotations/`],
    ['DELETE', `/editions/${EVENT_ID}/annotations/`],
    ['POST', `/editions/${EVENT_ID}/rollback/`],
    ['PUT', '/notifications/preferences/'],
    ['POST', '/auth/users/me/api_keys/'],
    ['DELETE', '/auth/users/me/api_keys/7/'],
    ['POST', '/auth/users/me/sandbox_api_keys/'],
    ['DELETE', '/auth/users/me/sandbox_api_keys/7/'],
  ])('relaie %s %s', (method, path) => {
    expect(relayedApiPath({ method, segments: pathOf(path) })).toBe(path);
  });

  it.each([
    // a neighbour method
    ['GET', `/buildings/${RNB_ID}/`],
    ['DELETE', `/buildings/${RNB_ID}/`],
    ['PATCH', '/auth/users/me/api_keys/7/'],
    // read server-side by the keys page
    ['GET', '/auth/users/me/api_keys/'],
    ['GET', '/auth/users/me/sandbox_api_keys/'],
    ['GET', '/notifications/preferences/'],
    // a neighbour path
    ['POST', '/buildings/guess/'],
    ['PATCH', '/buildings/ABC/'],
    ['POST', `/buildings/${RNB_ID}/history/`],
    ['POST', '/reports/abc/reply/'],
    ['PUT', '/editions/42/annotations/'],
    ['GET', '/auth/users/me/tokens/'],
    ['GET', '/auth/users/bWU=/api_keys/'],
    ['DELETE', '/auth/users/me/api_keys/7/extra/'],
    ['POST', '/auth/mfa/setup/'],
    ['POST', '/auth/logout/'],
    ['POST', '/login/'],
  ])('refuse %s %s', (method, path) => {
    expect(relayedApiPath({ method, segments: pathOf(path) })).toBeNull();
  });

  it('reconstruit le chemin à partir des segments validés', () => {
    expect(
      relayedApiPath({ method: 'PATCH', segments: ['buildings', '../x'] }),
    ).toBeNull();
    expect(
      relayedApiPath({
        method: 'POST',
        segments: ['reports', '1?a=b', 'reply'],
      }),
    ).toBeNull();
  });
});

describe('isSameOriginRequest', () => {
  const siteOrigin = 'https://rnb.beta.gouv.fr';

  it('accepte Sec-Fetch-Site: same-origin', () => {
    expect(
      isSameOriginRequest({
        secFetchSite: 'same-origin',
        origin: null,
        siteOrigin,
      }),
    ).toBe(true);
  });

  it.each(['cross-site', 'same-site', 'none'])(
    'refuse Sec-Fetch-Site: %s, même avec l’Origin du site',
    (secFetchSite) => {
      expect(
        isSameOriginRequest({ secFetchSite, origin: siteOrigin, siteOrigin }),
      ).toBe(false);
    },
  );

  it('sans Sec-Fetch-Site, accepte l’Origin du site', () => {
    expect(
      isSameOriginRequest({
        secFetchSite: null,
        origin: siteOrigin,
        siteOrigin,
      }),
    ).toBe(true);
  });

  it('sans Sec-Fetch-Site, refuse une Origin étrangère ou absente', () => {
    expect(
      isSameOriginRequest({
        secFetchSite: null,
        origin: 'https://evil.test',
        siteOrigin,
      }),
    ).toBe(false);
    expect(
      isSameOriginRequest({ secFetchSite: null, origin: null, siteOrigin }),
    ).toBe(false);
  });

  it('refuse tout sans origine du site configurée', () => {
    expect(
      isSameOriginRequest({
        secFetchSite: null,
        origin: siteOrigin,
        siteOrigin: null,
      }),
    ).toBe(false);
  });
});
