import Link from 'next/link';
import pageTitle from '@/utils/pageTitle';
import {
  API_KEYS_ENDPOINT,
  API_KEYS_PAGE_PATH,
  ApiKey,
  ApiKeyEnvironment,
  KEYS_REVIEW_ACCOUNT_PARAM,
  keysReviewUrl,
  parseKeysVerification,
} from '@/utils/apiKeys';
import { RnbApi, RnbApiError } from '@/utils/rnbApi';
import {
  createSessionRnbApi,
  getSessionUserId,
  requireSession,
} from '@/utils/serverSession';
import ApiKeysSection from './ApiKeysSection';
import ApiKeysReviewNotice from './ApiKeysReviewNotice';
import SessionLostNotice from './SessionLostNotice';

export const metadata = pageTitle('Mon compte');

enum SandboxUnavailable {
  NotConfigured = 'not_configured',
  NoAccount = 'no_sandbox_account',
  Failure = 'failure',
}

const SANDBOX_UNAVAILABLE_MESSAGE: Record<SandboxUnavailable, string> = {
  [SandboxUnavailable.NotConfigured]:
    "Le bac à sable n'est pas disponible sur ce site.",
  [SandboxUnavailable.NoAccount]:
    "Votre compte n'existe pas encore dans le bac à sable. L'équipe RNB a été prévenue du problème.",
  [SandboxUnavailable.Failure]:
    "Le bac à sable ne répond pas. L'équipe RNB a été prévenue du problème, réessayez plus tard.",
};

// Expected answers of the sandbox relay (404 without sandbox or account, 502
// on a sandbox failure); any other error is thrown
async function loadSandboxKeys(
  rnbApi: RnbApi,
): Promise<ApiKey[] | SandboxUnavailable> {
  try {
    return await rnbApi.get<ApiKey[]>(
      API_KEYS_ENDPOINT[ApiKeyEnvironment.Sandbox],
    );
  } catch (error) {
    if (!(error instanceof RnbApiError)) throw error;
    if (error.status === 502) return SandboxUnavailable.Failure;
    if (error.status !== 404) throw error;
    const { data } = error;
    const noAccount =
      data &&
      typeof data === 'object' &&
      'error' in data &&
      data.error === SandboxUnavailable.NoAccount;
    return noAccount
      ? SandboxUnavailable.NoAccount
      : SandboxUnavailable.NotConfigured;
  }
}

// The reset link names its account by its id in base64, without padding
async function isSignedInAccount(account: string): Promise<boolean> {
  return (
    Buffer.from(account, 'base64url').toString() === (await getSessionUserId())
  );
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const requestedVerification = parseKeysVerification(params.verification);
  const redirectParam =
    typeof params.redirect === 'string' ? params.redirect : null;
  const accountParam = params[KEYS_REVIEW_ACCOUNT_PARAM];
  const account = typeof accountParam === 'string' ? accountParam : undefined;
  const currentPath = requestedVerification
    ? keysReviewUrl({
        verification: requestedVerification,
        redirect: redirectParam ?? undefined,
        account,
      })
    : API_KEYS_PAGE_PATH;

  const session = await requireSession(currentPath);
  // A password reset of another account: nothing to review for this one
  const verification =
    account && !(await isSignedInAccount(account))
      ? null
      : requestedVerification;
  const rnbApi = await createSessionRnbApi(currentPath);
  const [productionKeys, sandboxKeys] = await Promise.all([
    rnbApi.get<ApiKey[]>(API_KEYS_ENDPOINT[ApiKeyEnvironment.Production]),
    loadSandboxKeys(rnbApi),
  ]);

  return (
    <>
      <h1>Mes clés d&apos;API</h1>
      <SessionLostNotice />
      {verification && (
        <ApiKeysReviewNotice
          verification={verification}
          redirect={redirectParam}
        />
      )}
      <p className="fr-mb-12v">
        Les clés d&apos;API sont nécessaires pour modifier le RNB via l&apos;API
        d&apos;édition. Créez une clé par outil : vous pourrez la supprimer sans
        toucher aux autres.
        <br />
        <a
          href="https://rnb-fr.gitbook.io/documentation/api-et-outils/api-batiments/editer-le-rnb"
          target="_blank"
        >
          Consulter la documentation de l&apos;API d&apos;édition
        </a>
      </p>

      <section
        className="block block--yellow fr-mb-8v"
        aria-labelledby="cles-bac-a-sable"
      >
        <h2 className="blockTitle" id="cles-bac-a-sable">
          Environnement bac à sable
        </h2>
        <p className="blockSubtitle">
          <a
            href="https://rnb-fr.gitbook.io/documentation/api-et-outils/bac-a-sable"
            target="_blank"
          >
            L&apos;environnement bac à sable
          </a>{' '}
          vous permet d&apos;expérimenter sans crainte d&apos;abîmer le RNB.
        </p>
        <div className="fr-my-6v">
          {/* Mounted even without the list: a key just created is shown once
              and must survive the refresh that follows, unless that refresh
              shows another account */}
          <ApiKeysSection
            key={session.username}
            account={session.username}
            environment={ApiKeyEnvironment.Sandbox}
            keys={Array.isArray(sandboxKeys) ? sandboxKeys : []}
            unavailableMessage={
              Array.isArray(sandboxKeys)
                ? undefined
                : SANDBOX_UNAVAILABLE_MESSAGE[sandboxKeys]
            }
          />
        </div>
      </section>

      <section className="block block--blue" aria-labelledby="cles-production">
        <h2 className="blockTitle" id="cles-production">
          <i className="fr-icon ri-error-warning-line"></i> Environnement de
          production
        </h2>
        <div className="blockSubtitle">
          <p>
            Écrire dans l&apos;environnement de production modifie directement
            le RNB et met vos contributions à disposition de tous.
          </p>
          <p>
            <b>
              Veillez à consulter la{' '}
              <Link href="/definition">définition du bâtiment</Link> et le{' '}
              <a href="https://rnb-fr.gitbook.io/documentation/api-et-outils/api-batiments/editer-le-rnb/guide-dedition-du-rnb">
                guide d&apos;édition
              </a>{' '}
              avant d&apos;éditer le RNB.
            </b>
          </p>
        </div>
        <div className="fr-my-6v">
          <ApiKeysSection
            key={session.username}
            account={session.username}
            environment={ApiKeyEnvironment.Production}
            keys={productionKeys}
          />
        </div>
      </section>
    </>
  );
}
