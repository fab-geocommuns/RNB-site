import * as Sentry from '@sentry/nextjs';
import type { AltchaWidgetElement } from 'altcha';

export enum CaptchaStatus {
  PENDING = 'pending',
  SOLVED = 'solved',
  ERROR = 'error',
}

export const VERIFY_ATTEMPTS = 3;
export const RETRY_DELAY_MS = 1_000;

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
  let solved = false;

  const runVerification = async () => {
    solved = false;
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
          solved = true;
          onStatus(CaptchaStatus.SOLVED);
          onPayload(result.payload);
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

  // Re-verifies only a solution already handed to the form: with a client
  // clock ahead of the server, the widget also fires `expired` during every
  // verification, and re-verifying then would loop.
  const handleExpired = () => {
    if (solved) {
      void runVerification();
    }
  };

  element.addEventListener('expired', handleExpired);
  void runVerification();
  return () => {
    cancelled = true;
    element.removeEventListener('expired', handleExpired);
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
