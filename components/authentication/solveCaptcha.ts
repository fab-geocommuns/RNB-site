import * as Sentry from '@sentry/nextjs';
import { GEOCAPTCHA_API } from '@/utils/geoCaptcha';

export enum CaptchaStatus {
  SOLVED = 'solved',
  CANCELLED = 'cancelled',
  UNAVAILABLE = 'unavailable',
}

export type CaptchaResult =
  | { status: CaptchaStatus.SOLVED; token: string | null }
  | { status: CaptchaStatus.CANCELLED }
  | { status: CaptchaStatus.UNAVAILABLE };

export const CAPTCHA_UNAVAILABLE_MESSAGE =
  "La vérification anti-robot n'a pas pu être chargée. Merci de réessayer plus tard.";

type LaunchOptions = {
  submit: (token: string) => void;
  cancel: () => void;
};

type GeoCaptcha = {
  captchas: unknown[];
  launch: (options: LaunchOptions) => void;
};

declare global {
  interface Window {
    geoCaptcha?: GeoCaptcha;
  }
}

// Once the captcha script has run, IGN only checks WebP support on an inline
// image before opening the window: no network, so a few seconds are plenty.
const WINDOW_OPEN_TIMEOUT_MS = 10_000;

// lib.js and the captcha script weigh under 40 KB together: a minute covers a
// very slow connection. A browser can wait forever on a server that never
// answers, which would keep the form locked.
const SCRIPTS_LOAD_TIMEOUT_MS = 60_000;

enum LibState {
  IDLE = 'idle',
  LOADING = 'loading',
  READY = 'ready',
}

let libState = LibState.IDLE;
let inFlight: Promise<CaptchaResult> | null = null;
// lib.js replaces window.geoCaptcha each time it runs, a late one included, and
// each captcha script binds to the value it finds: keep the attempt's own one.
let geoCaptchaInUse: GeoCaptcha | undefined;

export function solveCaptcha(): Promise<CaptchaResult> {
  if (process.env.NEXT_PUBLIC_ENABLE_CAPTCHA !== 'true') {
    return Promise.resolve({ status: CaptchaStatus.SOLVED, token: null });
  }
  // A second set of options would replace the first one in the window, whose
  // caller would then wait forever.
  if (libState === LibState.LOADING && inFlight) {
    return inFlight;
  }

  const result = new Promise<CaptchaResult>((resolve) => {
    const options: LaunchOptions = {
      submit: (token) => {
        markClosed();
        resolve({ status: CaptchaStatus.SOLVED, token });
      },
      cancel: () => {
        markClosed();
        resolve({ status: CaptchaStatus.CANCELLED });
      },
    };

    if (libState === LibState.READY && geoCaptchaInUse) {
      isolateTabKey();
      geoCaptchaInUse.launch(options);
      return;
    }
    libState = LibState.LOADING;
    loadLibrary({
      options,
      onUnavailable: () => resolve({ status: CaptchaStatus.UNAVAILABLE }),
    });
  });

  if (libState === LibState.LOADING) {
    inFlight = result;
  }
  return result;
}

function markClosed() {
  releaseTabKey();
  libState = LibState.READY;
  inFlight = null;
}

// A DSFR modal behind the captcha window (the header newsletter one) traps Tab
// from `window` and would keep the focus on the window's first button.
function stopTabPropagation(event: KeyboardEvent) {
  if (event.key === 'Tab') {
    event.stopPropagation();
  }
}

function isolateTabKey() {
  document.addEventListener('keydown', stopTabPropagation);
}

function releaseTabKey() {
  document.removeEventListener('keydown', stopTabPropagation);
}

function loadLibrary({
  options,
  onUnavailable,
}: {
  options: LaunchOptions;
  onUnavailable: () => void;
}) {
  const lib = document.createElement('script');
  lib.src = `${GEOCAPTCHA_API}/lib.js?dsfr=true`;
  lib.async = true;
  let captchaScript: HTMLScriptElement | undefined;
  // A removed script still runs once downloaded: its late events must neither
  // open a window for a settled attempt nor reset or replace the next one.
  let failed = false;

  const fail = (error: Error) => {
    if (failed) {
      return;
    }
    failed = true;
    clearTimeout(loadTimer);
    lib.remove();
    captchaScript?.remove();
    releaseTabKey();
    delete window.geoCaptcha;
    geoCaptchaInUse = undefined;
    libState = LibState.IDLE;
    inFlight = null;
    Sentry.captureException(error);
    onUnavailable();
  };

  const loadTimer = setTimeout(
    () => fail(new Error('Géocaptcha scripts did not load')),
    SCRIPTS_LOAD_TIMEOUT_MS,
  );
  lib.onerror = () => fail(new Error('Géocaptcha lib.js failed to load'));
  lib.onload = () => {
    if (failed) {
      if (geoCaptchaInUse) {
        window.geoCaptcha = geoCaptchaInUse;
      }
      return;
    }
    // lib.js adds its captcha script while running, just before this event:
    // an earlier one is left by an expired attempt whose lib.js ran late.
    captchaScript = Array.from(document.scripts).findLast((script) =>
      script.src.startsWith(`${GEOCAPTCHA_API}/captcha`),
    );
    const geoCaptcha = window.geoCaptcha;
    if (!captchaScript || !geoCaptcha) {
      fail(new Error('Géocaptcha lib.js did not add its captcha script'));
      return;
    }
    geoCaptchaInUse = geoCaptcha;
    captchaScript.addEventListener('error', () =>
      fail(new Error('Géocaptcha captcha script failed to load')),
    );
    // The load event also fires when the script throws while running.
    let opened = false;
    let openTimer: ReturnType<typeof setTimeout> | undefined;
    captchaScript.addEventListener('load', () => {
      clearTimeout(loadTimer);
      if (!opened && !failed) {
        openTimer = setTimeout(
          () => fail(new Error('Géocaptcha window did not open')),
          WINDOW_OPEN_TIMEOUT_MS,
        );
      }
    });
    watchOpening({
      geoCaptcha,
      options,
      onOpened: () => {
        opened = true;
        clearTimeout(loadTimer);
        clearTimeout(openTimer);
      },
    });
    // The captcha script replays this queue once ready. Calling launch() before
    // that would queue the options wrapped, and submit would never be called.
    isolateTabKey();
    geoCaptcha.captchas.push(options);
  };

  document.head.appendChild(lib);
}

// The captcha script assigns its own launch() over the queueing one, then
// replays the queue through it: that call returning means the window is open.
function watchOpening({
  geoCaptcha,
  options,
  onOpened,
}: {
  geoCaptcha: GeoCaptcha;
  options: LaunchOptions;
  onOpened: () => void;
}) {
  let launch = geoCaptcha.launch;
  let opened = false;
  Object.defineProperty(geoCaptcha, 'launch', {
    configurable: true,
    enumerable: true,
    get: () => (launchOptions: LaunchOptions) => {
      // A late captcha script bound to this instance replays the queue again.
      if (launchOptions === options && opened) {
        return;
      }
      launch.call(geoCaptcha, launchOptions);
      if (launchOptions === options) {
        opened = true;
        onOpened();
      }
    },
    set: (replacement: GeoCaptcha['launch']) => {
      launch = replacement;
    },
  });
}
