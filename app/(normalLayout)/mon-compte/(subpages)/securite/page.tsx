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

  const isProConnectSession = session.authProvider === 'proconnect';

  const rnbApi = await createSessionRnbApi('/mon-compte/securite');
  const { configured, has_password: hasPassword } = await rnbApi.get<{
    configured: unknown;
    has_password: unknown;
  }>('/auth/mfa/status/');
  if (typeof configured !== 'boolean') {
    throw new Error('GET auth/mfa/status returned no configured flag');
  }

  if (isProConnectSession) {
    if (typeof hasPassword !== 'boolean') {
      throw new Error('GET auth/mfa/status returned no has_password flag');
    }
    // Without a password, ProConnect is the only way to log in
    if (!hasPassword) {
      return (
        <>
          <h1>Sécurité</h1>
          <Notice
            title="La double authentification de votre compte est gérée par ProConnect."
            isClosable={false}
          />
        </>
      );
    }
  }

  if (!session.username) {
    throw new Error('Session without a username');
  }
  const userId = await getSessionUserId();
  if (!userId) {
    throw new Error('Session without a user id');
  }

  return (
    <>
      <h1>Sécurité</h1>
      {isProConnectSession && (
        <Notice
          className="fr-mb-4w"
          title="Ces réglages concernent la connexion avec votre email et votre mot de passe."
          description="ProConnect gère sa propre double authentification."
          isClosable={false}
        />
      )}
      <SecuritySettings
        username={session.username}
        mfaConfigured={configured}
        isProConnectSession={isProConnectSession}
        // In base64 like the password reset link
        keysReviewAccount={Buffer.from(userId).toString('base64url')}
      />
    </>
  );
}
