import { describe, expect, it } from 'vitest';
import {
  loginAfterSessionExpiredUrl,
  safeRedirectPath,
  sessionExpiredUrl,
} from './sessionExpired';

describe('safeRedirectPath', () => {
  it('garde un chemin du site', () => {
    expect(safeRedirectPath('/mon-compte/securite?x=1#a')).toBe(
      '/mon-compte/securite?x=1#a',
    );
  });

  it.each([
    null,
    '',
    'https://evil.test/',
    '//evil.test/',
    '/\\evil.test/',
    '/\t/evil.test/',
    '/\n/evil.test/',
    '//',
    '/.//evil.test/',
    '/..//evil.test/',
    '/a/..//evil.test/',
    '/%2e//evil.test/',
    '/.\\/evil.test/',
    'javascript:alert(1)',
  ])("renvoie à l'accueil pour %s", (value) => {
    expect(safeRedirectPath(value)).toBe('/');
  });
});

describe('URLs de fin de session', () => {
  it('passent par la route qui efface la session', () => {
    expect(sessionExpiredUrl('/edition?q=1')).toBe(
      '/api/auth/session-expiree?redirect=%2Fedition%3Fq%3D1',
    );
  });

  it('renvoient vers la connexion avec le message', () => {
    expect(loginAfterSessionExpiredUrl('//evil.test')).toBe(
      '/connexion?redirect=%2F&session=expiree',
    );
  });
});
