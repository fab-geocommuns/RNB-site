import { Notice } from '@codegouvfr/react-dsfr/Notice';
import SecuritySettings from './SecuritySettings';
import pageTitle from '@/utils/pageTitle';
import {
  createSessionRnbApi,
  getSessionUserId,
  requireSession,
} from '@/utils/serverSession';

export const metadata = pageTitle('Mon compte');

export default async function Page() {
  const session = await requireSession('/mon-compte/securite');

  if (session.authProvider === 'proconnect') {
    return (
      <>
        <h1>Sécurité</h1>
        <Notice
          title="Vous êtes connecté avec ProConnect, qui gère sa propre double authentification."
          description="Pour gérer celle de la connexion par email et mot de passe, reconnectez-vous de cette façon."
          isClosable={false}
        />
      </>
    );
  }

  const rnbApi = await createSessionRnbApi('/mon-compte/securite');
  const { configured } = await rnbApi.get<{ configured: unknown }>(
    '/auth/mfa/status/',
  );
  if (typeof configured !== 'boolean') {
    throw new Error('GET auth/mfa/status returned no configured flag');
  }
  if (!session.username) {
    throw new Error('Password session without a username');
  }
  const userId = await getSessionUserId();
  if (!userId) {
    throw new Error('Password session without a user id');
  }

  return (
    <>
      <h1>Sécurité</h1>
      <SecuritySettings
        username={session.username}
        mfaConfigured={configured}
        // In base64 like the password reset link
        keysReviewAccount={Buffer.from(userId).toString('base64url')}
      />
    </>
  );
}
