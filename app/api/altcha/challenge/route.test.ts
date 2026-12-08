import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { dynamic, GET } from './route';

describe('GET /api/altcha/challenge', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_ENABLE_CAPTCHA', 'true');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // Prerendered at build, one challenge would be served to everyone and
  // expire a few minutes after the deploy.
  it("n'est jamais rendue au build", () => {
    expect(dynamic).toBe('force-dynamic');
  });

  it('renvoie un défi signé, jamais mis en cache', async () => {
    vi.stubEnv('ALTCHA_HMAC_SECRET', 'test-secret');

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toMatchObject({
      parameters: expect.any(Object),
      signature: expect.any(String),
    });
  });

  it('lève une erreur quand le secret est absent', async () => {
    vi.stubEnv('ALTCHA_HMAC_SECRET', '');

    await expect(GET()).rejects.toThrow('ALTCHA_HMAC_SECRET is not configured');
  });

  it('répond 404 sans lire le secret quand le captcha est désactivé', async () => {
    vi.stubEnv('NEXT_PUBLIC_ENABLE_CAPTCHA', 'false');
    vi.stubEnv('ALTCHA_HMAC_SECRET', '');

    const response = await GET();

    expect(response.status).toBe(404);
  });
});
