'use client';

import { fr } from '@codegouvfr/react-dsfr';
import Alert from '@codegouvfr/react-dsfr/Alert';
import { useState } from 'react';
import InlineInputButton from '@/components/InlineInputButton';
import { UNEXPECTED_ERROR_MESSAGE } from '@/utils/actionResult';
import AltchaCaptcha, {
  SITE_CHALLENGE_URL,
} from '@/components/captcha/AltchaCaptcha';
import { subscribeToNewsletter } from './subscribe';

type Props = {
  formId?: string;
};

const captchaEnabled = process.env.NEXT_PUBLIC_ENABLE_CAPTCHA === 'true';

export default function NewsletterForm({ formId = 'newsletter-form' }: Props) {
  const [captchaSolution, setCaptchaSolution] = useState<string | null>(null);
  // The captcha is mounted when the user engages with the field, not on page
  // load (the form lives in the header modal of every page), and unmounted
  // after each submit so that every submit solves a fresh challenge.
  const [captchaMounted, setCaptchaMounted] = useState(false);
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

    try {
      const result = await subscribeToNewsletter({ email, captchaSolution });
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
      setCaptchaSolution(null);
      setCaptchaMounted(false);
    }
  };

  return (
    <form id={formId} onSubmit={handleSubmit}>
      <InlineInputButton
        label="Adresse email"
        buttonLabel="S'inscrire"
        disabled={submitting || (captchaEnabled && !captchaSolution)}
        nativeInputProps={{
          type: 'email',
          id: `${formId}-email`,
          name: 'email',
          placeholder: 'Votre adresse email',
          required: true,
          onFocus: () => setCaptchaMounted(true),
          onInput: () => setCaptchaMounted(true),
        }}
      />
      {captchaEnabled && captchaMounted && (
        <div className={fr.cx('fr-mt-1w')}>
          <AltchaCaptcha
            challengeUrl={SITE_CHALLENGE_URL}
            onChange={setCaptchaSolution}
          />
        </div>
      )}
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
