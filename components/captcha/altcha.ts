import {
  createChallenge,
  randomInt,
  verifySolution,
  type Challenge,
  type Payload,
} from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/pbkdf2';
import { deriveHmacKeySecret } from 'altcha-lib/frameworks/nextjs';

const ALGORITHM = 'PBKDF2/SHA-256';
// 0.6 to 1.4 s of solving in a browser.
const COST = 5_000;
const COUNTER_MIN = 200;
const COUNTER_MAX = 500;
// No record of used challenges: a solved payload can be replayed until then.
export const CHALLENGE_TTL_SECONDS = 300;

export const CAPTCHA_REFUSED_MESSAGE = 'Vérification anti-robot invalide.';

export enum CaptchaCheck {
  PASSED = 'passed',
  REFUSED = 'refused',
}

export const isCaptchaEnabled = () =>
  process.env.NEXT_PUBLIC_ENABLE_CAPTCHA === 'true';

export async function createAltchaChallenge(): Promise<Challenge> {
  const secret = process.env.ALTCHA_HMAC_SECRET;
  if (!secret) {
    throw new Error('ALTCHA_HMAC_SECRET is not configured');
  }

  return createChallenge({
    algorithm: ALGORITHM,
    cost: COST,
    counter: randomInt(COUNTER_MAX, COUNTER_MIN),
    expiresAt: Math.floor(Date.now() / 1000) + CHALLENGE_TTL_SECONDS,
    deriveKey,
    hmacSignatureSecret: secret,
    hmacKeySignatureSecret: await deriveHmacKeySecret(secret),
  });
}

export async function checkAltcha({
  payload,
}: {
  payload: string | null;
}): Promise<CaptchaCheck> {
  if (!isCaptchaEnabled()) {
    return CaptchaCheck.PASSED;
  }
  const secret = process.env.ALTCHA_HMAC_SECRET;
  if (!secret) {
    throw new Error('Captcha is misconfigured');
  }
  if (!payload) {
    return CaptchaCheck.REFUSED;
  }

  const decoded = decodePayload(payload);
  if (!decoded) {
    return CaptchaCheck.REFUSED;
  }

  const { verified } = await verifySolution({
    challenge: decoded.challenge,
    solution: decoded.solution,
    deriveKey,
    hmacSignatureSecret: secret,
    hmacKeySignatureSecret: await deriveHmacKeySecret(secret),
  });
  return verified ? CaptchaCheck.PASSED : CaptchaCheck.REFUSED;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isScalar = (value: unknown): boolean =>
  typeof value === 'string' || typeof value === 'number';

// A malformed payload from the browser is a refusal, not an incident:
// verifySolution throws on a challenge without parameters, with a non-string
// signature or with a deeply nested parameter. Our challenges never set `data`,
// so every legitimate parameter is a string or a number.
function decodePayload(payload: string): Payload | null {
  let decoded: unknown;
  try {
    decoded = JSON.parse(atob(payload));
  } catch {
    return null;
  }

  if (
    !isObject(decoded) ||
    !isObject(decoded.challenge) ||
    !isObject(decoded.challenge.parameters) ||
    !Object.values(decoded.challenge.parameters).every(isScalar) ||
    typeof decoded.challenge.signature !== 'string'
  ) {
    return null;
  }
  return decoded as unknown as Payload;
}
