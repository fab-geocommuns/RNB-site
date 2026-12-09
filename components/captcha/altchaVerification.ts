import * as Sentry from '@sentry/nextjs';
import type { AltchaWidgetElement } from 'altcha';

export enum CaptchaStatus {
  PENDING = 'pending',
  SOLVED = 'solved',
  ERROR = 'error',
}

export const VERIFY_ATTEMPTS = 3;
export const RETRY_DELAY_MS = 1_000;
// Challenges from the site and from the API expire 5 minutes after they are
// issued. The solution is renewed a minute earlier, timed from the solve: the
// widget's own `expired` event follows the browser clock, which can be off.
export const RENEW_AFTER_MS = 4 * 60_000;

export type AltchaWidget = EventTarget &
  Pick<AltchaWidgetElement, 'verify' | 'getState'>;

// Runs the widget's proof of work and reports each step to the form.
// Returns a function that stops it.
export function startAltchaVerification({
  element,
  loadWidget,
  onStatus,
  onPayload,
}: {
  element: AltchaWidget;
  loadWidget: () => Promise<unknown>;
  onStatus: (status: CaptchaStatus) => void;
  onPayload: (payload: string | null) => void;
}): () => void {
  let cancelled = false;
  let renewal: ReturnType<typeof setTimeout> | undefined;

  const runVerification = async () => {
    onStatus(CaptchaStatus.PENDING);
    onPayload(null);
    try {
      await loadWidget();
      await widgetReady(element);
      if (cancelled) {
        return;
      }
      // verify() resolves to null when the challenge request fails (network
      // cut, slow cold start): retry before giving up.
      for (let attempt = 1; attempt <= VERIFY_ATTEMPTS; attempt++) {
        if (attempt > 1) {
          await delay(RETRY_DELAY_MS);
        }
        if (cancelled) {
          return;
        }
        const result = await element.verify();
        if (cancelled) {
          return;
        }
        if (result?.payload) {
          onStatus(CaptchaStatus.SOLVED);
          onPayload(result.payload);
          renewal = setTimeout(() => void runVerification(), RENEW_AFTER_MS);
          return;
        }
      }
      onStatus(CaptchaStatus.ERROR);
      Sentry.captureException(new Error('ALTCHA verification failed'), {
        extra: { widgetState: element.getState() },
      });
    } catch (error) {
      if (cancelled) {
        return;
      }
      onStatus(CaptchaStatus.ERROR);
      Sentry.captureException(error);
    }
  };

  void runVerification();
  return () => {
    cancelled = true;
    clearTimeout(renewal);
  };
}

const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

// The element creates its methods one microtask after it is connected, then
// dispatches `load`.
function widgetReady(element: AltchaWidget): Promise<void> {
  if (typeof element.verify === 'function') {
    return Promise.resolve();
  }
  return new Promise((resolve) =>
    element.addEventListener('load', () => resolve(), { once: true }),
  );
}
