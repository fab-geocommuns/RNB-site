'use client';

import { fr } from '@codegouvfr/react-dsfr';
import Alert from '@codegouvfr/react-dsfr/Alert';
import Button from '@codegouvfr/react-dsfr/Button';
import { useSession } from 'next-auth/react';

// The tab reads no session any more: signed out elsewhere, or a failed read while
// the session is still open. The reload is left to the user: offline, an
// automatic one would replace the page with the browser error page.
export default function SessionLostNotice() {
  const { status } = useSession();
  if (status !== 'unauthenticated') return null;

  return (
    <Alert
      className={fr.cx('fr-mb-8v')}
      severity="warning"
      small
      closable={false}
      description={
        <>
          <p className={fr.cx('fr-mb-2v')}>
            Vous n&apos;êtes plus connecté, ou la connexion au site est coupée.
            Rechargez la page pour créer ou supprimer des clés.
          </p>
          <Button size="small" onClick={() => window.location.reload()}>
            Recharger la page
          </Button>
        </>
      }
    />
  );
}
