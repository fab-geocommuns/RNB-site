import { describe, expect, it } from 'vitest';
import {
  isLegacySessionCookieName,
  isSessionCookieName,
} from './sessionCookie';

describe('isSessionCookieName', () => {
  it.each([
    'rnb.session-token',
    '__Secure-rnb.session-token',
    'rnb.session-token.0',
    '__Secure-rnb.session-token.12',
  ])('reconnaît %s', (name) => {
    expect(isSessionCookieName(name)).toBe(true);
  });

  it.each([
    'next-auth.session-token',
    'next-auth.csrf-token',
    'rnb.session-token-x',
    'heap',
  ])('ignore %s', (name) => {
    expect(isSessionCookieName(name)).toBe(false);
  });
});

describe('isLegacySessionCookieName', () => {
  it.each([
    'next-auth.session-token',
    '__Secure-next-auth.session-token',
    'next-auth.session-token.0',
  ])('reconnaît %s', (name) => {
    expect(isLegacySessionCookieName(name)).toBe(true);
  });

  it.each(['rnb.session-token', 'next-auth.callback-url'])(
    'ignore %s',
    (name) => {
      expect(isLegacySessionCookieName(name)).toBe(false);
    },
  );
});
