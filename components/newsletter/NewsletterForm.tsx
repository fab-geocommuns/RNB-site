'use client';

import { fr } from '@codegouvfr/react-dsfr';
import Alert from '@codegouvfr/react-dsfr/Alert';
import { useState } from 'react';
import {
  CAPTCHA_UNAVAILABLE_MESSAGE,
  CaptchaStatus,
  solveCaptcha,
} from '@/components/authentication/solveCaptcha';
import InlineInputButton from '@/components/InlineInputButton';
import { UNEXPECTED_ERROR_MESSAGE } from '@/utils/actionResult';
import { subscribeToNewsletter } from './subscribe';

type Props = {
  formId?: string;
};

export default function NewsletterForm({ formId = 'newsletter-form' }: Props) {
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    message: string;
    success: boolean;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const email = new FormData(e.currentTarget).get('email') as string;

    setSubmitting(true);
    setFeedback(null);

    const captchaResult = await solveCaptcha();
    if (captchaResult.status === CaptchaStatus.CANCELLED) {
      setSubmitting(false);
      return;
    }
    if (captchaResult.status === CaptchaStatus.UNAVAILABLE) {
      setFeedback({ message: CAPTCHA_UNAVAILABLE_MESSAGE, success: false });
      setSubmitting(false);
      return;
    }

    try {
      const result = await subscribeToNewsletter({
        email,
        captchaSolution: captchaResult.token,
      });
      setFeedback(
        result.status === 'success'
          ? { message: 'Merci de votre inscription !', success: true }
          : {
              message:
                result.errors.email ??
                result.errors.captcha ??
                UNEXPECTED_ERROR_MESSAGE,
              success: false,
            },
      );
    } catch {
      // Errors thrown by the action are already reported by onRequestError.
      setFeedback({ message: UNEXPECTED_ERROR_MESSAGE, success: false });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form id={formId} onSubmit={handleSubmit}>
      <InlineInputButton
        label="Adresse email"
        buttonLabel="S'inscrire"
        disabled={submitting}
        nativeInputProps={{
          type: 'email',
          id: `${formId}-email`,
          name: 'email',
          placeholder: 'Votre adresse email',
          required: true,
        }}
      />
      {feedback && (
        <div className={fr.cx('fr-mt-1w')}>
          <Alert
            description={feedback.message}
            severity={feedback.success ? 'success' : 'error'}
            closable={false}
            small={true}
          />
        </div>
      )}
    </form>
  );
}
