'use client';

import { fr } from '@codegouvfr/react-dsfr';
import Alert from '@codegouvfr/react-dsfr/Alert';
import Button from '@codegouvfr/react-dsfr/Button';
import { useEffect, useState } from 'react';
import { KeysVerification } from '@/utils/apiKeys';
import { isSafeRedirectUrl } from '@/utils/isSafeRedirectUrl';

const CHANGE_DONE: Record<KeysVerification, string> = {
  [KeysVerification.Mfa]: 'La double authentification est activée.',
  [KeysVerification.Password]: 'Votre mot de passe a été changé.',
};

// After a 2FA activation or a password change: the other sessions are closed,
// the API keys are kept, so the user checks them
export default function ApiKeysReviewNotice({
  verification,
  redirect,
}: {
  verification: KeysVerification;
  redirect: string | null;
}) {
  // isSafeRedirectUrl needs the browser location
  const [continueUrl, setContinueUrl] = useState<string | null>(null);
  useEffect(() => {
    setContinueUrl(redirect && isSafeRedirectUrl(redirect) ? redirect : null);
  }, [redirect]);

  return (
    <Alert
      className={fr.cx('fr-mb-8v')}
      severity="info"
      title="Vérifiez vos clés d'API"
      closable={false}
      description={
        <>
          <p className={fr.cx('fr-mb-2v')}>
            {CHANGE_DONE[verification]} Vos sessions ouvertes sur d&apos;autres
            navigateurs ont été fermées, vos clés d&apos;API sont conservées.
            Supprimez ci-dessous celles que vous ne reconnaissez pas.
          </p>
          {continueUrl && (
            <Button linkProps={{ href: continueUrl }}>Continuer</Button>
          )}
        </>
      }
    />
  );
}
