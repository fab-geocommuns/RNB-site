import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Les options sont calculées au chargement du module : chaque test fixe
// l'environnement puis recharge le module.
const loadOptions = async () => {
  vi.resetModules();
  return import('./sentryOptions');
};

const DSN = 'https://key@sentry.example/1';

describe('sentryOptions', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', '');
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', '');
    vi.stubEnv('VERCEL_ENV', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('désactive Sentry sans DSN, même en build de prod', async () => {
    const { sentryEnabled, sentryBaseOptions } = await loadOptions();

    expect(sentryEnabled).toBe(false);
    expect(sentryBaseOptions.enabled).toBe(false);
    expect(sentryBaseOptions.dsn).toBeUndefined();
  });

  it('active Sentry avec un DSN en build de prod', async () => {
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', DSN);

    const { sentryEnabled, sentryBaseOptions } = await loadOptions();

    expect(sentryEnabled).toBe(true);
    expect(sentryBaseOptions.enabled).toBe(true);
    expect(sentryBaseOptions.dsn).toBe(DSN);
  });

  it('laisse Sentry coupé en développement, même avec un DSN', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', DSN);

    const { sentryEnabled, sentryBaseOptions } = await loadOptions();

    expect(sentryEnabled).toBe(false);
    expect(sentryBaseOptions.enabled).toBe(false);
  });

  it('nomme l’environnement vercel-<VERCEL_ENV> côté serveur', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');

    const { sentryBaseOptions } = await loadOptions();

    expect(sentryBaseOptions.environment).toBe('vercel-production');
  });

  it('nomme l’environnement depuis NEXT_PUBLIC_VERCEL_ENV côté client', async () => {
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'preview');

    const { sentryBaseOptions } = await loadOptions();

    expect(sentryBaseOptions.environment).toBe('vercel-preview');
  });

  it('préfère NEXT_PUBLIC_VERCEL_ENV, seule lisible dans le navigateur', async () => {
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'preview');
    vi.stubEnv('VERCEL_ENV', 'production');

    const { sentryBaseOptions } = await loadOptions();

    expect(sentryBaseOptions.environment).toBe('vercel-preview');
  });

  it('nomme l’environnement hors-vercel en dehors de Vercel', async () => {
    const { sentryBaseOptions } = await loadOptions();

    expect(sentryBaseOptions.environment).toBe('hors-vercel');
  });
});
