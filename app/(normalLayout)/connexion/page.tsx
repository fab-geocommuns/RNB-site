import { auth } from '@/app/api/auth/[...nextauth]/auth';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import pageTitle from '@/utils/pageTitle';
import styles from '@/styles/login.module.scss';
import AuthBlock from '@/components/authentication/AuthBlock';
import MfaAuthAnnouncement from '@/components/authentication/MfaAuthAnnouncement';
import { Alert } from '@codegouvfr/react-dsfr/Alert';
import {
  SESSION_EXPIRED_PARAM,
  SESSION_EXPIRED_VALUE,
} from '@/utils/sessionExpired';

export const metadata = pageTitle('Se connecter');

export default async function ConnexionPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await auth();
  if (session) {
    redirect('/edition');
  }

  const params = await searchParams;
  const redirectUrl = params.redirect as string | undefined;
  const sessionExpired =
    params[SESSION_EXPIRED_PARAM] === SESSION_EXPIRED_VALUE;
  const headersList = await headers();

  if (redirectUrl) {
    const requestHost = headersList.get('host');
    const requestProtocol = headersList.get('x-forwarded-proto');
    const requestUrlRoot = requestProtocol
      ? `${requestProtocol}://${requestHost}`
      : `https://${requestHost}`;

    try {
      const redirectUrlObj = new URL(redirectUrl, requestUrlRoot);
      const requestUrlObj = new URL(requestUrlRoot);

      if (redirectUrlObj.origin !== requestUrlObj.origin) {
        throw new Error('Mauvaise origine');
      }
    } catch {
      redirect('/connexion');
    }
  }

  return (
    <main className="fr-pt-md-4w" role="main">
      <div className="fr-container fr-container--fluid fr-mb-md-14v">
        <MfaAuthAnnouncement />
        <div className="fr-grid-row fr-grid-row--gutters">
          <div className="fr-col-12 fr-col-md-6">
            <div
              className={`fr-container ${styles.shell} fr-px-md-12v fr-py-10v fr-py-md-14v`}
            >
              {sessionExpired && (
                <Alert
                  className="fr-mb-6v"
                  severity="info"
                  title="Votre session a expiré"
                  description="Reconnectez-vous pour continuer."
                  small={false}
                />
              )}
              <AuthBlock mode="login" />
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
