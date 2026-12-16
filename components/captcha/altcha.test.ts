import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createChallenge, solveChallenge } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/pbkdf2';
import { deriveHmacKeySecret } from 'altcha-lib/frameworks/nextjs';

import {
  CaptchaCheck,
  checkAltcha,
  createAltchaChallenge,
  CHALLENGE_TTL_SECONDS,
} from './altcha';

const SECRET = 'test-secret';

const nowInSeconds = () => Math.floor(Date.now() / 1000);

const encode = (value: unknown) => btoa(JSON.stringify(value));

// Cheap challenge (cost 1, small counter) so each test solves it in a few ms.
async function solvedPayload({
  secret = SECRET,
  expiresAt = nowInSeconds() + 60,
}: { secret?: string; expiresAt?: number } = {}) {
  const challenge = await createChallenge({
    algorithm: 'PBKDF2/SHA-256',
    cost: 1,
    counter: 5,
    expiresAt,
    deriveKey,
    hmacSignatureSecret: secret,
    hmacKeySignatureSecret: await deriveHmacKeySecret(secret),
  });
  const solution = await solveChallenge({ challenge, deriveKey });
  return { challenge, solution };
}

describe('checkAltcha', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_ENABLE_CAPTCHA', 'true');
    vi.stubEnv('ALTCHA_HMAC_SECRET', SECRET);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('passe sans vérifier quand le captcha est désactivé', async () => {
    vi.stubEnv('NEXT_PUBLIC_ENABLE_CAPTCHA', 'false');
    expect(await checkAltcha({ payload: 'not-a-payload' })).toBe(
      CaptchaCheck.PASSED,
    );
  });

  it('lève une erreur quand le secret est absent', async () => {
    vi.stubEnv('ALTCHA_HMAC_SECRET', '');
    await expect(checkAltcha({ payload: 'abc' })).rejects.toThrow(
      'Captcha is misconfigured',
    );
  });

  it('refuse quand la solution est absente', async () => {
    expect(await checkAltcha({ payload: null })).toBe(CaptchaCheck.REFUSED);
  });

  it('passe quand la solution est valide', async () => {
    expect(await checkAltcha({ payload: encode(await solvedPayload()) })).toBe(
      CaptchaCheck.PASSED,
    );
  });

  it.each([
    ["du texte qui n'est pas du base64", '%%%'],
    ["du base64 qui n'est pas du JSON", btoa('not json')],
    ['un tableau JSON', encode([])],
    ['un défi sans paramètres', encode({ challenge: {}, solution: {} })],
    ['une solution sans défi', encode({ solution: {} })],
    [
      "une signature qui n'est pas une chaîne",
      encode({
        challenge: { parameters: {}, signature: Array(64).fill(0) },
        solution: {},
      }),
    ],
    [
      'un paramètre imbriqué sur 5 000 niveaux',
      btoa(
        `{"challenge":{"parameters":{"data":${'{"a":'.repeat(5_000)}1${'}'.repeat(5_000)}},"signature":"x"},"solution":{}}`,
      ),
    ],
  ])("refuse sans lever d'erreur %s", async (_label, payload) => {
    expect(await checkAltcha({ payload })).toBe(CaptchaCheck.REFUSED);
  });

  it('refuse une solution absente du payload', async () => {
    const { challenge } = await solvedPayload();
    expect(await checkAltcha({ payload: encode({ challenge }) })).toBe(
      CaptchaCheck.REFUSED,
    );
  });

  it('refuse un défi modifié après signature', async () => {
    const { challenge, solution } = await solvedPayload();
    const tampered = {
      ...challenge,
      parameters: { ...challenge.parameters, cost: 2 },
    };
    expect(
      await checkAltcha({ payload: encode({ challenge: tampered, solution }) }),
    ).toBe(CaptchaCheck.REFUSED);
  });

  it('refuse un défi signé avec un autre secret', async () => {
    const payload = encode(await solvedPayload({ secret: 'other-secret' }));
    expect(await checkAltcha({ payload })).toBe(CaptchaCheck.REFUSED);
  });

  it('refuse un défi expiré', async () => {
    const payload = encode(
      await solvedPayload({ expiresAt: nowInSeconds() - 1 }),
    );
    expect(await checkAltcha({ payload })).toBe(CaptchaCheck.REFUSED);
  });

  it('refuse une clé dérivée fausse', async () => {
    const { challenge, solution } = await solvedPayload();
    const wrongSolution = { ...solution, derivedKey: '00'.repeat(32) };
    expect(
      await checkAltcha({
        payload: encode({ challenge, solution: wrongSolution }),
      }),
    ).toBe(CaptchaCheck.REFUSED);
  });

  // Accepted ceiling: no record of used challenges, a solution stays valid
  // until its challenge expires.
  it("accepte deux fois la même solution tant que le défi n'a pas expiré", async () => {
    const payload = encode(await solvedPayload());
    expect(await checkAltcha({ payload })).toBe(CaptchaCheck.PASSED);
    expect(await checkAltcha({ payload })).toBe(CaptchaCheck.PASSED);
  });
});

describe('createAltchaChallenge', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('lève une erreur quand le secret est absent', async () => {
    vi.stubEnv('ALTCHA_HMAC_SECRET', '');
    await expect(createAltchaChallenge()).rejects.toThrow(
      'ALTCHA_HMAC_SECRET is not configured',
    );
  });

  it('renvoie un défi signé qui expire après la durée de validité', async () => {
    vi.stubEnv('ALTCHA_HMAC_SECRET', SECRET);
    const challenge = await createAltchaChallenge();

    expect(challenge.signature).toEqual(expect.any(String));
    expect(challenge.parameters).toMatchObject({
      algorithm: 'PBKDF2/SHA-256',
      cost: expect.any(Number),
      keySignature: expect.any(String),
    });
    expect(challenge.parameters.expiresAt).toBeGreaterThanOrEqual(
      nowInSeconds() + CHALLENGE_TTL_SECONDS - 2,
    );
    expect(challenge.parameters.expiresAt).toBeLessThanOrEqual(
      nowInSeconds() + CHALLENGE_TTL_SECONDS + 2,
    );
  });
});
