import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getSession, signOut, captureException } = vi.hoisted(() => ({
  getSession: vi.fn(),
  signOut: vi.fn(),
  captureException: vi.fn(),
}));
vi.mock('next-auth/react', () => ({ getSession, signOut }));
vi.mock('@sentry/nextjs', () => ({ captureException }));

import {
  isSigningOut,
  keepProConnectLogoutUrl,
  signOutUser,
} from './signOutUser';

const LOGOUT_URL = 'https://proconnect.example/logout';
const INITIAL_URL = 'http://localhost:3000/edition';

const fetchMock = vi.fn();
const location = { href: INITIAL_URL };

beforeEach(() => {
  location.href = INITIAL_URL;
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('window', { location });
  // Unreadable: the provider shown by the page applies
  getSession.mockResolvedValue(null);
  fetchMock.mockImplementation(async () =>
    Response.json({ logout_url: LOGOUT_URL }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const expectLocalSignOut = () => {
  expect(signOut).toHaveBeenLastCalledWith();
  expect(isSigningOut()).toBe(false);
  expect(location.href).toBe(INITIAL_URL);
};

describe('signOutUser', () => {
  it('signs a password session out locally', async () => {
    await signOutUser(undefined);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(captureException).not.toHaveBeenCalled();
    expectLocalSignOut();
  });

  it('signs out locally once another tab has opened a password session', async () => {
    getSession.mockResolvedValue({ username: 'compte' });

    await signOutUser('proconnect');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledTimes(1);
    expectLocalSignOut();
  });

  it('reports a refused ProConnect logout, then signs out locally', async () => {
    fetchMock.mockImplementation(async () =>
      Response.json({ error: 'Logout failed' }, { status: 502 }),
    );

    await signOutUser('proconnect');

    expect(captureException).toHaveBeenCalledWith(
      new Error('proconnect-logout failed: 502'),
    );
    expect(signOut).toHaveBeenCalledTimes(1);
    expectLocalSignOut();
  });

  it('reports a failed session closing, then signs out locally', async () => {
    const error = new Error('Failed to fetch');
    signOut.mockRejectedValueOnce(error);

    await signOutUser('proconnect');

    expect(captureException).toHaveBeenCalledWith(error);
    expect(signOut).toHaveBeenCalledTimes(2);
    expectLocalSignOut();
  });

  const refuseSession = () =>
    fetchMock.mockImplementation(async () =>
      Response.json({ error: 'Session refused' }, { status: 401 }),
    );

  it('reports a session refused by the API, then signs out locally', async () => {
    refuseSession();

    await signOutUser('proconnect');

    expect(captureException).toHaveBeenCalledWith(
      new Error('proconnect-logout failed: 401'),
    );
    expectLocalSignOut();
  });

  it('reports a logout address it could not keep, without throwing', async () => {
    const error = new Error('Failed to fetch');
    fetchMock.mockRejectedValueOnce(error);

    await keepProConnectLogoutUrl();

    expect(captureException).toHaveBeenCalledWith(error);
    expect(signOut).not.toHaveBeenCalled();
  });

  // `isSigningOut()` stays true from here on: keep the tests above first
  it('goes to the kept address once the API refuses the session', async () => {
    await keepProConnectLogoutUrl();
    refuseSession();

    await signOutUser('proconnect');

    expect(signOut.mock.calls).toEqual([[{ redirect: false }]]);
    expect(location.href).toBe(LOGOUT_URL);
    expect(captureException).not.toHaveBeenCalled();
  });

  it('closes a ProConnect session, then goes to ProConnect', async () => {
    let signingOutDuringSignOut = false;
    signOut.mockImplementation(async () => {
      signingOutDuringSignOut = isSigningOut();
    });

    await signOutUser('proconnect');

    expect(signOut.mock.calls).toEqual([[{ redirect: false }]]);
    expect(signingOutDuringSignOut).toBe(true);
    expect(location.href).toBe(LOGOUT_URL);
    expect(captureException).not.toHaveBeenCalled();
  });

  it('goes to ProConnect once another tab has signed in with it', async () => {
    getSession.mockResolvedValue({ authProvider: 'proconnect' });

    await signOutUser(undefined);

    expect(signOut.mock.calls).toEqual([[{ redirect: false }]]);
    expect(location.href).toBe(LOGOUT_URL);
  });

  it('runs a single sign-out for two simultaneous calls', async () => {
    await Promise.all([signOutUser('proconnect'), signOutUser('proconnect')]);

    expect(fetchMock.mock.calls).toEqual([['/api/auth/proconnect-logout']]);
    expect(signOut.mock.calls).toEqual([[{ redirect: false }]]);
    expect(location.href).toBe(LOGOUT_URL);
  });
});
