import { describe, it, expect, vi, beforeEach, afterEach, Mock } from 'vitest';

const captureException = vi.hoisted(() => vi.fn());
vi.mock('@sentry/nextjs', () => ({ captureException }));

import {
  AltchaWidget,
  CaptchaStatus,
  RENEW_AFTER_MS,
  RETRY_DELAY_MS,
  startAltchaVerification,
  VERIFY_ATTEMPTS,
} from './altchaVerification';

type WidgetMethods = { verify: Mock; getState: Mock };

// The real element is an EventTarget whose methods appear just before `load`.
function fakeWidget({ ready = true }: { ready?: boolean } = {}) {
  const element = new EventTarget();
  const methods: WidgetMethods = {
    verify: vi.fn(),
    getState: vi.fn().mockReturnValue('error'),
  };
  if (ready) {
    Object.assign(element, methods);
  }
  return { element, methods };
}

function start({
  element,
  loadWidget = vi.fn().mockResolvedValue(undefined),
}: {
  element: EventTarget;
  loadWidget?: () => Promise<unknown>;
}) {
  const onStatus = vi.fn();
  const onPayload = vi.fn();
  const dispose = startAltchaVerification({
    element: element as AltchaWidget,
    loadWidget,
    onStatus,
    onPayload,
  });
  return { onStatus, onPayload, dispose };
}

const statuses = (onStatus: Mock) => onStatus.mock.calls.map(([s]) => s);
const payloads = (onPayload: Mock) => onPayload.mock.calls.map(([p]) => p);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('startAltchaVerification', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    captureException.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('transmet la solution quand la première vérification réussit', async () => {
    const { element, methods } = fakeWidget();
    methods.verify.mockResolvedValue({ payload: 'payload' });

    const { onStatus, onPayload } = start({ element });
    await vi.advanceTimersByTimeAsync(0);

    expect(statuses(onStatus)).toEqual([
      CaptchaStatus.PENDING,
      CaptchaStatus.SOLVED,
    ]);
    expect(payloads(onPayload)).toEqual([null, 'payload']);
    expect(methods.verify).toHaveBeenCalledTimes(1);
  });

  it('réessaie après une seconde quand le défi ne répond pas', async () => {
    const { element, methods } = fakeWidget();
    methods.verify
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ payload: 'payload' });

    const { onStatus, onPayload } = start({ element });
    await vi.advanceTimersByTimeAsync(0);
    expect(methods.verify).toHaveBeenCalledTimes(1);
    expect(statuses(onStatus)).toEqual([CaptchaStatus.PENDING]);

    await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS);

    expect(methods.verify).toHaveBeenCalledTimes(2);
    expect(statuses(onStatus)).toEqual([
      CaptchaStatus.PENDING,
      CaptchaStatus.SOLVED,
    ]);
    expect(payloads(onPayload)).toEqual([null, 'payload']);
  });

  it("signale l'échec à Sentry après le dernier essai, sans essai de plus", async () => {
    const { element, methods } = fakeWidget();
    methods.verify.mockResolvedValue(null);

    const { onStatus, onPayload } = start({ element });
    await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS * VERIFY_ATTEMPTS * 2);

    expect(methods.verify).toHaveBeenCalledTimes(VERIFY_ATTEMPTS);
    expect(statuses(onStatus)).toEqual([
      CaptchaStatus.PENDING,
      CaptchaStatus.ERROR,
    ]);
    expect(payloads(onPayload)).toEqual([null]);
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledWith(
      new Error('ALTCHA verification failed'),
      { extra: { widgetState: 'error' } },
    );
  });

  it("signale à Sentry l'exception qui interrompt la vérification", async () => {
    const { element, methods } = fakeWidget();
    const failure = new Error('chunk load failed');

    const { onStatus } = start({
      element,
      loadWidget: vi.fn().mockRejectedValue(failure),
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(methods.verify).not.toHaveBeenCalled();
    expect(statuses(onStatus)).toEqual([
      CaptchaStatus.PENDING,
      CaptchaStatus.ERROR,
    ]);
    expect(captureException).toHaveBeenCalledWith(failure);
  });

  it('attend que le widget soit prêt avant de vérifier', async () => {
    const { element, methods } = fakeWidget({ ready: false });
    methods.verify.mockResolvedValue({ payload: 'payload' });

    const { onStatus } = start({ element });
    await vi.advanceTimersByTimeAsync(0);
    expect(statuses(onStatus)).toEqual([CaptchaStatus.PENDING]);

    Object.assign(element, methods);
    element.dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(0);

    expect(methods.verify).toHaveBeenCalledTimes(1);
    expect(statuses(onStatus)).toEqual([
      CaptchaStatus.PENDING,
      CaptchaStatus.SOLVED,
    ]);
  });

  it('renouvelle la solution avant que le défi expire', async () => {
    const { element, methods } = fakeWidget();
    methods.verify
      .mockResolvedValueOnce({ payload: 'first' })
      .mockResolvedValueOnce({ payload: 'second' });

    const { onStatus, onPayload } = start({ element });
    await vi.advanceTimersByTimeAsync(RENEW_AFTER_MS - 1);
    expect(methods.verify).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);

    expect(methods.verify).toHaveBeenCalledTimes(2);
    expect(payloads(onPayload)).toEqual([null, 'first', null, 'second']);
    expect(statuses(onStatus)).toEqual([
      CaptchaStatus.PENDING,
      CaptchaStatus.SOLVED,
      CaptchaStatus.PENDING,
      CaptchaStatus.SOLVED,
    ]);
  });

  // With a browser clock minutes ahead, the widget fires `expired` while it
  // solves and never again.
  it("renouvelle la solution même quand le widget signale l'expiration pendant le calcul", async () => {
    const { element, methods } = fakeWidget();
    const verification = deferred<{ payload: string }>();
    methods.verify
      .mockReturnValueOnce(verification.promise)
      .mockResolvedValueOnce({ payload: 'second' });

    const { onPayload } = start({ element });
    await vi.advanceTimersByTimeAsync(0);
    element.dispatchEvent(new Event('expired'));
    verification.resolve({ payload: 'first' });
    await vi.advanceTimersByTimeAsync(0);
    expect(methods.verify).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(RENEW_AFTER_MS);

    expect(methods.verify).toHaveBeenCalledTimes(2);
    expect(payloads(onPayload)).toEqual([null, 'first', null, 'second']);
  });

  it('ne renouvelle plus la solution une fois arrêtée', async () => {
    const { element, methods } = fakeWidget();
    methods.verify.mockResolvedValue({ payload: 'payload' });

    const { dispose } = start({ element });
    await vi.advanceTimersByTimeAsync(0);
    dispose();
    await vi.advanceTimersByTimeAsync(RENEW_AFTER_MS * 2);

    expect(methods.verify).toHaveBeenCalledTimes(1);
  });

  it('ne rappelle plus le formulaire une fois arrêtée', async () => {
    const { element, methods } = fakeWidget();
    const verification = deferred<{ payload: string }>();
    methods.verify.mockReturnValue(verification.promise);

    const { onStatus, onPayload, dispose } = start({ element });
    await vi.advanceTimersByTimeAsync(0);
    dispose();
    verification.resolve({ payload: 'payload' });
    await vi.advanceTimersByTimeAsync(RENEW_AFTER_MS);

    expect(statuses(onStatus)).toEqual([CaptchaStatus.PENDING]);
    expect(payloads(onPayload)).toEqual([null]);
    expect(methods.verify).toHaveBeenCalledTimes(1);
  });
});
