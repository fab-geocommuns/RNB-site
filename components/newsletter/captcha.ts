import { GEOCAPTCHA_API } from '@/utils/geoCaptcha';

export enum CaptchaMode {
  VERIFY = 'verify',
  SKIP = 'skip',
  MISCONFIGURED = 'misconfigured',
}

export function captchaMode({
  enabled,
  hasAppId,
  hasApiKey,
}: {
  enabled: boolean;
  hasAppId: boolean;
  hasApiKey: boolean;
}): CaptchaMode {
  if (!enabled) {
    return CaptchaMode.SKIP;
  }
  return hasAppId && hasApiKey ? CaptchaMode.VERIFY : CaptchaMode.MISCONFIGURED;
}

export const CAPTCHA_REFUSED_MESSAGE = 'Vérification anti-robot invalide.';

export enum CaptchaCheck {
  PASSED = 'passed',
  REFUSED = 'refused',
}

// JWE compact token; the first character rules out `.` and `..` path segments.
const TOKEN_FORMAT = /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,4095}$/;

export async function checkCaptcha({
  captchaSolution,
}: {
  captchaSolution: string | null;
}): Promise<CaptchaCheck> {
  const appId = process.env.GEOCAPTCHA_APP_ID;
  const apiKey = process.env.GEOCAPTCHA_API_KEY;

  const mode = captchaMode({
    enabled: process.env.NEXT_PUBLIC_ENABLE_CAPTCHA === 'true',
    hasAppId: !!appId,
    hasApiKey: !!apiKey,
  });

  if (mode === CaptchaMode.SKIP) {
    return CaptchaCheck.PASSED;
  }
  if (mode === CaptchaMode.MISCONFIGURED) {
    throw new Error('Captcha is misconfigured');
  }
  // Server action arguments are untrusted at runtime, whatever the types say.
  if (
    typeof captchaSolution !== 'string' ||
    !TOKEN_FORMAT.test(captchaSolution)
  ) {
    return CaptchaCheck.REFUSED;
  }

  const solved = await verifyCaptcha({
    token: captchaSolution,
    appId: appId!,
    apiKey: apiKey!,
  });
  return solved ? CaptchaCheck.PASSED : CaptchaCheck.REFUSED;
}

async function verifyCaptcha({
  token,
  appId,
  apiKey,
}: {
  token: string;
  appId: string;
  apiKey: string;
}): Promise<boolean> {
  const response = await fetch(
    `${GEOCAPTCHA_API}/challenge/${encodeURIComponent(token)}/validation`,
    {
      headers: { 'x-app-id': appId, 'x-api-key': apiKey },
      // A followed redirect would forward the key headers to its target.
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    },
  );
  // 400: unreadable, unknown or expired token, or a referer not registered for the app.
  if (response.status === 400) {
    return false;
  }
  if (response.status !== 200) {
    throw new Error(
      `Géocaptcha validation failed with HTTP ${response.status}`,
    );
  }
  const body = await response.json().catch((error: unknown) => {
    throw new Error('Géocaptcha validation returned a body that is not JSON', {
      cause: error,
    });
  });
  if (typeof body?.result !== 'boolean') {
    throw new Error('Géocaptcha validation returned an unexpected body');
  }
  return body.result;
}
