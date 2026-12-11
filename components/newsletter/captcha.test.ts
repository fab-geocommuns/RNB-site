import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import {
  captchaMode,
  CaptchaMode,
  checkCaptcha,
  CaptchaCheck,
} from './captcha';

const TOKEN = 'eyJhbGciOiJkaXIifQ..iv.cipher.tag';

describe('captchaMode', () => {
  it('ignore la vérification quand le captcha est désactivé', () => {
    expect(
      captchaMode({ enabled: false, hasAppId: true, hasApiKey: true }),
    ).toBe(CaptchaMode.SKIP);
  });

  it("vérifie quand le captcha est activé avec l'identifiant et la clé", () => {
    expect(
      captchaMode({ enabled: true, hasAppId: true, hasApiKey: true }),
    ).toBe(CaptchaMode.VERIFY);
  });

  it("signale une mauvaise configuration quand l'identifiant est absent", () => {
    expect(
      captchaMode({ enabled: true, hasAppId: false, hasApiKey: true }),
    ).toBe(CaptchaMode.MISCONFIGURED);
  });

  it('signale une mauvaise configuration quand la clé est absente', () => {
    expect(
      captchaMode({ enabled: true, hasAppId: true, hasApiKey: false }),
    ).toBe(CaptchaMode.MISCONFIGURED);
  });
});

describe('checkCaptcha', () => {
  const fetchMock = vi.fn();

  const answer = ({ status, body }: { status: number; body?: unknown }) =>
    fetchMock.mockResolvedValue(
      new Response(
        body === undefined ? '<html></html>' : JSON.stringify(body),
        {
          status,
        },
      ),
    );

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('NEXT_PUBLIC_ENABLE_CAPTCHA', 'true');
    vi.stubEnv('GEOCAPTCHA_APP_ID', 'app-id');
    vi.stubEnv('GEOCAPTCHA_API_KEY', 'api-key');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('passe sans vérifier quand le captcha est désactivé', async () => {
    vi.stubEnv('NEXT_PUBLIC_ENABLE_CAPTCHA', 'false');
    expect(await checkCaptcha({ captchaSolution: null })).toBe(
      CaptchaCheck.PASSED,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['GEOCAPTCHA_APP_ID', 'GEOCAPTCHA_API_KEY'])(
    'lève une erreur quand %s est absente',
    async (name) => {
      vi.stubEnv(name, '');
      await expect(checkCaptcha({ captchaSolution: TOKEN })).rejects.toThrow(
        'Captcha is misconfigured',
      );
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['absente', null],
    ['non textuelle', 42],
    ['vide', ''],
    ['avec un segment de chemin', '../x'],
    ['réduite à ..', '..'],
    ['trop longue', 'a'.repeat(4097)],
  ])(
    'refuse sans appel réseau une solution %s',
    async (_label, captchaSolution) => {
      expect(
        await checkCaptcha({ captchaSolution: captchaSolution as string }),
      ).toBe(CaptchaCheck.REFUSED);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('passe quand Géocaptcha valide le jeton', async () => {
    answer({ status: 200, body: { result: true } });
    expect(await checkCaptcha({ captchaSolution: TOKEN })).toBe(
      CaptchaCheck.PASSED,
    );
    expect(fetchMock).toHaveBeenCalledWith(
      `https://geocaptcha.ign.fr/api/v1/challenge/${TOKEN}/validation`,
      expect.objectContaining({
        headers: { 'x-app-id': 'app-id', 'x-api-key': 'api-key' },
        redirect: 'error',
      }),
    );
  });

  it('refuse quand Géocaptcha renvoie result false', async () => {
    answer({ status: 200, body: { result: false } });
    expect(await checkCaptcha({ captchaSolution: TOKEN })).toBe(
      CaptchaCheck.REFUSED,
    );
  });

  it('refuse quand Géocaptcha répond 400', async () => {
    answer({
      status: 400,
      body: { result: false, msg: 'Application unknown' },
    });
    expect(await checkCaptcha({ captchaSolution: TOKEN })).toBe(
      CaptchaCheck.REFUSED,
    );
  });

  it('lève une erreur sans le jeton quand Géocaptcha répond 403', async () => {
    answer({ status: 403 });
    const error = await checkCaptcha({ captchaSolution: TOKEN }).catch(
      (e: Error) => e,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(
      'Géocaptcha validation failed with HTTP 403',
    );
    expect((error as Error).message).not.toContain(TOKEN);
  });

  it('lève une erreur de service quand Géocaptcha répond 200 sans JSON', async () => {
    answer({ status: 200 });
    const error = await checkCaptcha({ captchaSolution: TOKEN }).catch(
      (e: Error) => e,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(
      'Géocaptcha validation returned a body that is not JSON',
    );
  });

  it.each([
    ['un tableau', []],
    ['un objet vide', {}],
    ['null', null],
    ['un objet sans result', { success: true }],
    ['un result non booléen', { result: 'true' }],
  ])(
    'lève une erreur de service quand Géocaptcha répond 200 avec %s',
    async (_label, body) => {
      answer({ status: 200, body });
      await expect(checkCaptcha({ captchaSolution: TOKEN })).rejects.toThrow(
        'Géocaptcha validation returned an unexpected body',
      );
    },
  );

  it("propage l'erreur réseau", async () => {
    const failure = new TypeError('fetch failed');
    fetchMock.mockRejectedValue(failure);
    await expect(checkCaptcha({ captchaSolution: TOKEN })).rejects.toBe(
      failure,
    );
  });
});
