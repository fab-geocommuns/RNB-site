'use client';

import type { AltchaWidgetElement } from 'altcha';
import 'altcha/types/react';
import { useEffect, useRef, useState } from 'react';
import CaptchaStatusMessage from './CaptchaStatusMessage';
import { CaptchaStatus, startAltchaVerification } from './altchaVerification';

// Challenges issued by the site itself (newsletter, ADS access request).
export const SITE_CHALLENGE_URL = '/api/altcha/challenge';

type Props = {
  challengeUrl: string;
  onChange: (payload: string | null) => void;
};

export default function AltchaCaptcha({ challengeUrl, onChange }: Props) {
  const widget = useRef<AltchaWidgetElement>(null);
  const [status, setStatus] = useState(CaptchaStatus.PENDING);
  // Incremented by the retry button: the effect starts a new verification.
  const [attempt, setAttempt] = useState(0);

  // An attribute, read before the widget mounts: configure() comes too late to
  // hide its checkbox or to stop it from recording pointer and scroll events.
  const configuration = JSON.stringify({
    challenge: challengeUrl,
    display: 'invisible',
    auto: 'off',
    humanInteractionSignature: false,
  });

  useEffect(
    () =>
      startAltchaVerification({
        element: widget.current!,
        // Loaded on engagement to keep the widget out of every page's bundle.
        loadWidget: () => import('altcha'),
        onStatus: setStatus,
        onPayload: onChange,
      }),
    [onChange, attempt],
  );

  return (
    <div>
      <altcha-widget ref={widget} configuration={configuration} />
      <CaptchaStatusMessage
        status={status}
        onRetry={() => setAttempt((previous) => previous + 1)}
      />
    </div>
  );
}
