import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

const CAPTCHA_SCRIPT_SRC = 'https://geocaptcha.ign.fr/api/v1/captcha-dsfr.js';
const SCRIPTS_LOAD_DEADLINE_MS = 60_000;

type FakeScript = {
  src: string;
  async: boolean;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  remove: ReturnType<typeof vi.fn>;
  addEventListener: ReturnType<typeof vi.fn>;
};

const fakeScript = (src = ''): FakeScript => ({
  src,
  async: false,
  onload: null,
  onerror: null,
  remove: vi.fn(),
  addEventListener: vi.fn(),
});

const stubBrowser = () => {
  const scripts: FakeScript[] = [];
  const document = {
    createElement: vi.fn(() => fakeScript()),
    head: { appendChild: vi.fn((script: FakeScript) => scripts.push(script)) },
    scripts,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  const window: { geoCaptcha?: unknown } = {};
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', window);
  return { document, window, scripts };
};

const loadModule = async () => {
  vi.resetModules();
  const Sentry = await import('@sentry/nextjs');
  const launcher = await import('./solveCaptcha');
  return { Sentry, ...launcher };
};

describe('solveCaptcha', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NEXT_PUBLIC_ENABLE_CAPTCHA', 'true');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('résout sans jeton ni script quand le captcha est désactivé', async () => {
    vi.stubEnv('NEXT_PUBLIC_ENABLE_CAPTCHA', 'false');
    const { document } = stubBrowser();
    const { solveCaptcha, CaptchaStatus } = await loadModule();

    expect(await solveCaptcha()).toEqual({
      status: CaptchaStatus.SOLVED,
      token: null,
    });
    expect(document.createElement).not.toHaveBeenCalled();
  });

  it('signale et renvoie UNAVAILABLE quand lib.js ne se charge pas, puis réessaie', async () => {
    const { scripts, window } = stubBrowser();
    const { solveCaptcha, CaptchaStatus, Sentry } = await loadModule();

    const pending = solveCaptcha();
    const [lib] = scripts;
    expect(lib.src).toBe('https://geocaptcha.ign.fr/api/v1/lib.js?dsfr=true');
    window.geoCaptcha = { captchas: [], launch: vi.fn() };
    lib.onerror!();

    expect(await pending).toEqual({ status: CaptchaStatus.UNAVAILABLE });
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    expect(lib.remove).toHaveBeenCalled();
    expect(window.geoCaptcha).toBeUndefined();

    void solveCaptcha();
    expect(scripts).toHaveLength(2);
    expect(scripts[1]).not.toBe(lib);
  });

  it("signale et renvoie UNAVAILABLE quand lib.js n'ajoute pas le script du captcha", async () => {
    const { scripts, window } = stubBrowser();
    const { solveCaptcha, CaptchaStatus, Sentry } = await loadModule();

    const pending = solveCaptcha();
    const [lib] = scripts;
    window.geoCaptcha = { captchas: [], launch: vi.fn() };
    lib.onload!();

    expect(await pending).toEqual({ status: CaptchaStatus.UNAVAILABLE });
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    expect(lib.remove).toHaveBeenCalled();
    expect(window.geoCaptcha).toBeUndefined();
  });

  it('signale et renvoie UNAVAILABLE quand le script du captcha ne se charge pas, puis réessaie', async () => {
    const { document, scripts, window } = stubBrowser();
    const { solveCaptcha, CaptchaStatus, Sentry } = await loadModule();

    const pending = solveCaptcha();
    const [lib] = scripts;
    const captchaScript = fakeScript(CAPTCHA_SCRIPT_SRC);
    scripts.push(captchaScript);
    window.geoCaptcha = { captchas: [], launch: vi.fn() };
    lib.onload!();
    const [, onError] = captchaScript.addEventListener.mock.calls.find(
      ([type]) => type === 'error',
    )!;
    onError();

    expect(await pending).toEqual({ status: CaptchaStatus.UNAVAILABLE });
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    expect(lib.remove).toHaveBeenCalled();
    expect(captchaScript.remove).toHaveBeenCalled();
    expect(window.geoCaptcha).toBeUndefined();
    const [, onKeydown] = document.addEventListener.mock.calls[0];
    expect(document.removeEventListener).toHaveBeenCalledWith(
      'keydown',
      onKeydown,
    );

    void solveCaptcha();
    expect(scripts).toHaveLength(3);
    expect(scripts[2]).not.toBe(lib);
  });

  describe('quand un script ne répond pas', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('signale et renvoie UNAVAILABLE quand lib.js reste sans réponse, puis ignore sa réponse tardive', async () => {
      const { document, scripts, window } = stubBrowser();
      const { solveCaptcha, CaptchaStatus, Sentry } = await loadModule();
      let result: unknown;
      void solveCaptcha().then((value) => (result = value));
      const [lib] = scripts;

      await vi.advanceTimersByTimeAsync(SCRIPTS_LOAD_DEADLINE_MS - 1);
      expect(result).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);

      expect(result).toEqual({ status: CaptchaStatus.UNAVAILABLE });
      expect(Sentry.captureException).toHaveBeenCalledTimes(1);
      expect(lib.remove).toHaveBeenCalled();

      const retry = solveCaptcha();
      expect(scripts).toHaveLength(2);
      // lib.js of the first attempt runs late: no window for its options, and
      // its events leave the retry alone.
      const lateGeoCaptcha = { captchas: [] as unknown[], launch: vi.fn() };
      window.geoCaptcha = lateGeoCaptcha;
      scripts.push(fakeScript(CAPTCHA_SCRIPT_SRC));
      lib.onload!();
      lib.onerror!();

      expect(lateGeoCaptcha.captchas).toHaveLength(0);
      expect(document.addEventListener).not.toHaveBeenCalled();
      expect(Sentry.captureException).toHaveBeenCalledTimes(1);
      expect(solveCaptcha()).toBe(retry);
      expect(scripts).toHaveLength(3);
    });

    it("rouvre la fenêtre avec le captcha déjà lancé quand lib.js d'un essai expiré arrive après coup", async () => {
      const { scripts, window } = stubBrowser();
      const { solveCaptcha, CaptchaStatus } = await loadModule();
      void solveCaptcha();
      const [expiredLib] = scripts;
      await vi.advanceTimersByTimeAsync(SCRIPTS_LOAD_DEADLINE_MS);

      const retry = solveCaptcha();
      const [, lib] = scripts;
      scripts.push(fakeScript(CAPTCHA_SCRIPT_SRC));
      const geoCaptcha = {
        captchas: [] as { cancel: () => void }[],
        launch: vi.fn(),
      };
      window.geoCaptcha = geoCaptcha;
      lib.onload!();
      // What IGN's captcha script does: replace launch, then replay the queue.
      const ignLaunch = vi.fn();
      geoCaptcha.launch = ignLaunch;
      const [options] = geoCaptcha.captchas;
      geoCaptcha.launch(options as never);

      // lib.js of the expired attempt runs: it replaces window.geoCaptcha.
      const lateGeoCaptcha = { captchas: [] as unknown[], launch: vi.fn() };
      window.geoCaptcha = lateGeoCaptcha;
      scripts.push(fakeScript(CAPTCHA_SCRIPT_SRC));
      expiredLib.onload!();
      options.cancel();
      expect(await retry).toEqual({ status: CaptchaStatus.CANCELLED });

      void solveCaptcha();
      expect(ignLaunch).toHaveBeenCalledTimes(2);
      expect(lateGeoCaptcha.launch).not.toHaveBeenCalled();
    });

    it("garde l'instance de l'essai en cours quand lib.js d'un essai expiré s'exécute juste après la sienne", async () => {
      const { scripts, window } = stubBrowser();
      const { solveCaptcha } = await loadModule();
      void solveCaptcha();
      const [expiredLib] = scripts;
      await vi.advanceTimersByTimeAsync(SCRIPTS_LOAD_DEADLINE_MS);

      void solveCaptcha();
      const [, lib] = scripts;
      // One response serves both lib.js: the retry's runs, then the expired one.
      scripts.push(fakeScript(CAPTCHA_SCRIPT_SRC));
      const geoCaptcha = { captchas: [] as unknown[], launch: vi.fn() };
      window.geoCaptcha = geoCaptcha;
      lib.onload!();
      window.geoCaptcha = { captchas: [], launch: vi.fn() };
      scripts.push(fakeScript(CAPTCHA_SCRIPT_SRC));
      expiredLib.onload!();
      expect(window.geoCaptcha).toBe(geoCaptcha);

      // Each captcha script binds to window.geoCaptcha and replays its queue.
      const ignLaunch = vi.fn();
      for (const captchaScriptRun of [1, 2]) {
        const instance = window.geoCaptcha as typeof geoCaptcha;
        instance.launch = ignLaunch;
        instance.captchas.forEach((queued) => instance.launch(queued));
        expect(ignLaunch, `run ${captchaScriptRun}`).toHaveBeenCalledTimes(1);
      }
    });

    it("ignore l'échec du script du captcha laissé par un essai expiré", async () => {
      const { scripts, window } = stubBrowser();
      const { solveCaptcha, Sentry } = await loadModule();
      void solveCaptcha();
      const [expiredLib] = scripts;
      await vi.advanceTimersByTimeAsync(SCRIPTS_LOAD_DEADLINE_MS);
      expect(Sentry.captureException).toHaveBeenCalledTimes(1);
      // lib.js of the expired attempt runs before the retry starts.
      window.geoCaptcha = { captchas: [], launch: vi.fn() };
      const expiredCaptchaScript = fakeScript(CAPTCHA_SCRIPT_SRC);
      scripts.push(expiredCaptchaScript);
      expiredLib.onload!();

      let result: unknown;
      void solveCaptcha().then((value) => (result = value));
      const lib = scripts[scripts.length - 1];
      const captchaScript = fakeScript(CAPTCHA_SCRIPT_SRC);
      scripts.push(captchaScript);
      window.geoCaptcha = { captchas: [], launch: vi.fn() };
      lib.onload!();
      expiredCaptchaScript.addEventListener.mock.calls
        .filter(([type]) => type === 'error')
        .forEach(([, onError]) => onError());
      await vi.advanceTimersByTimeAsync(0);

      expect(result).toBeUndefined();
      expect(Sentry.captureException).toHaveBeenCalledTimes(1);
      expect(captchaScript.addEventListener).toHaveBeenCalledWith(
        'error',
        expect.any(Function),
      );
    });

    it('signale et renvoie UNAVAILABLE quand le script du captcha reste sans réponse', async () => {
      const { document, scripts, window } = stubBrowser();
      const { solveCaptcha, CaptchaStatus, Sentry } = await loadModule();
      let result: unknown;
      void solveCaptcha().then((value) => (result = value));
      const [lib] = scripts;
      const captchaScript = fakeScript(CAPTCHA_SCRIPT_SRC);
      scripts.push(captchaScript);
      window.geoCaptcha = { captchas: [], launch: vi.fn() };
      lib.onload!();

      await vi.advanceTimersByTimeAsync(SCRIPTS_LOAD_DEADLINE_MS);

      expect(result).toEqual({ status: CaptchaStatus.UNAVAILABLE });
      expect(Sentry.captureException).toHaveBeenCalledTimes(1);
      expect(lib.remove).toHaveBeenCalled();
      expect(captchaScript.remove).toHaveBeenCalled();
      expect(window.geoCaptcha).toBeUndefined();
      const [, onKeydown] = document.addEventListener.mock.calls[0];
      expect(document.removeEventListener).toHaveBeenCalledWith(
        'keydown',
        onKeydown,
      );
    });
  });

  describe('quand le script du captcha a été exécuté', () => {
    const IGN_DELAY_MS = 10_000;

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const startUntilCaptchaScriptRan = async () => {
      const browser = stubBrowser();
      const loaded = await loadModule();
      let result: unknown;
      void loaded.solveCaptcha().then((value) => (result = value));
      const [lib] = browser.scripts;
      const captchaScript = fakeScript(CAPTCHA_SCRIPT_SRC);
      browser.scripts.push(captchaScript);
      const geoCaptcha = {
        captchas: [] as { submit: (token: string) => void }[],
        launch: vi.fn(),
      };
      browser.window.geoCaptcha = geoCaptcha;
      lib.onload!();
      // A slow download of the captcha script is not a failure.
      await vi.advanceTimersByTimeAsync(SCRIPTS_LOAD_DEADLINE_MS - 1);
      expect(result).toBeUndefined();
      const [, onLoad] = captchaScript.addEventListener.mock.calls.find(
        ([type]) => type === 'load',
      )!;
      onLoad();
      return {
        ...browser,
        ...loaded,
        lib,
        captchaScript,
        geoCaptcha,
        result: () => result,
      };
    };

    it("signale et renvoie UNAVAILABLE quand la fenêtre ne s'ouvre pas, puis réessaie", async () => {
      const {
        document,
        scripts,
        window,
        lib,
        captchaScript,
        result,
        solveCaptcha,
        CaptchaStatus,
        Sentry,
      } = await startUntilCaptchaScriptRan();

      await vi.advanceTimersByTimeAsync(IGN_DELAY_MS - 1);
      expect(result()).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);

      expect(result()).toEqual({ status: CaptchaStatus.UNAVAILABLE });
      expect(Sentry.captureException).toHaveBeenCalledTimes(1);
      expect(lib.remove).toHaveBeenCalled();
      expect(captchaScript.remove).toHaveBeenCalled();
      expect(window.geoCaptcha).toBeUndefined();
      const [, onKeydown] = document.addEventListener.mock.calls[0];
      expect(document.removeEventListener).toHaveBeenCalledWith(
        'keydown',
        onKeydown,
      );

      void solveCaptcha();
      expect(scripts).toHaveLength(3);
      expect(scripts[2]).not.toBe(lib);
    });

    it('ne compte pas le temps passé dans la fenêtre ouverte', async () => {
      const { geoCaptcha, result, CaptchaStatus, Sentry } =
        await startUntilCaptchaScriptRan();
      const ignLaunch = vi.fn();

      // What IGN's captcha script does: replace launch, then replay the queue.
      geoCaptcha.launch = ignLaunch;
      const [options] = geoCaptcha.captchas;
      geoCaptcha.launch(options as never);
      expect(ignLaunch).toHaveBeenCalledWith(options);

      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(result()).toBeUndefined();
      expect(Sentry.captureException).not.toHaveBeenCalled();

      options.submit('token');
      await vi.advanceTimersByTimeAsync(0);
      expect(result()).toEqual({
        status: CaptchaStatus.SOLVED,
        token: 'token',
      });
    });
  });

  it('bloque la remontée de Tab vers la page tant que la fenêtre est ouverte', async () => {
    const { document, scripts, window } = stubBrowser();
    const { solveCaptcha, CaptchaStatus } = await loadModule();

    const pending = solveCaptcha();
    const [lib] = scripts;
    scripts.push(fakeScript(CAPTCHA_SCRIPT_SRC));
    const geoCaptcha = {
      captchas: [] as { submit: (token: string) => void }[],
      launch: vi.fn(),
    };
    window.geoCaptcha = geoCaptcha;
    lib.onload!();

    expect(document.addEventListener).toHaveBeenCalledWith(
      'keydown',
      expect.any(Function),
    );
    const [, onKeydown] = document.addEventListener.mock.calls[0];
    const tab = { key: 'Tab', stopPropagation: vi.fn() };
    const escape = { key: 'Escape', stopPropagation: vi.fn() };
    onKeydown(tab);
    onKeydown(escape);
    expect(tab.stopPropagation).toHaveBeenCalled();
    expect(escape.stopPropagation).not.toHaveBeenCalled();
    expect(document.removeEventListener).not.toHaveBeenCalled();

    geoCaptcha.captchas[0].submit('token');

    expect(await pending).toEqual({
      status: CaptchaStatus.SOLVED,
      token: 'token',
    });
    expect(document.removeEventListener).toHaveBeenCalledWith(
      'keydown',
      onKeydown,
    );
  });
});
