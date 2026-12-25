'use client';

import { fr } from '@codegouvfr/react-dsfr';
import Alert from '@codegouvfr/react-dsfr/Alert';
import Button from '@codegouvfr/react-dsfr/Button';
import Input from '@codegouvfr/react-dsfr/Input';
import { createModal } from '@codegouvfr/react-dsfr/Modal';
import { Notice } from '@codegouvfr/react-dsfr/Notice';
import { Table } from '@codegouvfr/react-dsfr/Table';
import * as Sentry from '@sentry/nextjs';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import CopyButton from '@/components/CopyButton';
import { UNEXPECTED_ERROR_MESSAGE } from '@/utils/actionResult';
import {
  API_KEYS_ENDPOINT,
  ApiKey,
  ApiKeyEnvironment,
  CreatedApiKey,
} from '@/utils/apiKeys';
import { formatDate } from '@/utils/date';
import { isSessionExpiredError, RnbApiError } from '@/utils/rnbApi';
import { useRnbApi } from '@/utils/useRnbApi';

const ENVIRONMENT_LABEL: Record<ApiKeyEnvironment, string> = {
  [ApiKeyEnvironment.Production]: 'de production',
  [ApiKeyEnvironment.Sandbox]: 'du bac à sable',
};

const deleteModals: Record<
  ApiKeyEnvironment,
  ReturnType<typeof createModal>
> = {
  [ApiKeyEnvironment.Production]: createModal({
    id: 'delete-api-key-production',
    isOpenedByDefault: false,
  }),
  [ApiKeyEnvironment.Sandbox]: createModal({
    id: 'delete-api-key-sandbox',
    isOpenedByDefault: false,
  }),
};

// Expected refusal of the name (blank once trimmed, too long), shown on the field
const nameErrorOf = (error: unknown): string | null => {
  if (!(error instanceof RnbApiError) || error.status !== 400) return null;
  const { data } = error;
  if (
    data &&
    typeof data === 'object' &&
    'name' in data &&
    Array.isArray(data.name)
  ) {
    return data.name.join(' ');
  }
  return null;
};

// A refused session already leaves the page for the login: nothing to report
const reportUnexpected = (error: unknown) => {
  if (!isSessionExpiredError(error)) Sentry.captureException(error);
};

const DateCell = ({ value }: { value: string }) => (
  // The server and the browser may format a date in different time zones
  <time dateTime={value} suppressHydrationWarning>
    {formatDate(value)}
  </time>
);

export default function ApiKeysSection({
  account,
  environment,
  keys,
  unavailableMessage,
}: {
  // Owner of the keys: creations and deletions are refused for another account
  account: string | undefined;
  environment: ApiKeyEnvironment;
  keys: ApiKey[];
  // Shown in place of the list and the form when the keys cannot be read
  unavailableMessage?: string;
}) {
  const rnbApi = useRnbApi({ account });
  const { status: sessionStatus, data: session } = useSession();
  const router = useRouter();
  const endpoint = API_KEYS_ENDPOINT[environment];
  const deleteModal = deleteModals[environment];

  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [createdKey, setCreatedKey] = useState<CreatedApiKey | null>(null);
  const [keyToDelete, setKeyToDelete] = useState<ApiKey | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const canAct = sessionStatus === 'authenticated' && !isBusy;
  // Another account may sign in from another tab before the page is refreshed:
  // it must not see the key of the account of the page
  const visibleKey = session?.username === account ? createdKey : null;

  const createKey = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canAct) return;
    setIsBusy(true);
    setNameError(null);
    setFailed(false);
    try {
      setCreatedKey(await rnbApi.post<CreatedApiKey>(endpoint, { name }));
      setName('');
      router.refresh();
    } catch (error) {
      const refusal = nameErrorOf(error);
      if (refusal) {
        setNameError(refusal);
      } else {
        reportUnexpected(error);
        setFailed(true);
      }
    } finally {
      setIsBusy(false);
    }
  };

  const askToDelete = (key: ApiKey) => {
    setKeyToDelete(key);
    deleteModal.open();
  };

  const deleteKey = async () => {
    if (!keyToDelete || !canAct) return;
    setIsBusy(true);
    setFailed(false);
    try {
      await rnbApi.delete(`${endpoint}${keyToDelete.id}/`);
      if (createdKey?.id === keyToDelete.id) setCreatedKey(null);
      router.refresh();
    } catch (error) {
      reportUnexpected(error);
      setFailed(true);
    } finally {
      deleteModal.close();
      setKeyToDelete(null);
      setIsBusy(false);
    }
  };

  return (
    <>
      {failed && (
        <div className={fr.cx('fr-mb-3w')}>
          <Alert
            severity="error"
            description={UNEXPECTED_ERROR_MESSAGE}
            closable={false}
            small
          />
        </div>
      )}

      {visibleKey && (
        <Alert
          className={fr.cx('fr-mb-3w')}
          severity="success"
          title={`Clé créée : ${visibleKey.name}`}
          closable={false}
          description={
            <>
              <p className={fr.cx('fr-mb-2v')}>
                Copiez-la maintenant : elle ne sera plus affichée.
              </p>
              <p className={fr.cx('fr-mb-2v')}>
                {/* A key has no break opportunity: let it wrap on a narrow screen */}
                <code
                  data-testid="created-api-key"
                  style={{ overflowWrap: 'anywhere' }}
                >
                  {visibleKey.key}
                </code>
              </p>
              <CopyButton
                valueToCopy={visibleKey.key}
                label="Copier la clé"
                okMsg="Clé copiée"
              />
            </>
          }
        />
      )}

      {unavailableMessage ? (
        <Notice
          title={unavailableMessage}
          severity="warning"
          iconDisplayed
          isClosable={false}
        />
      ) : (
        <>
          {keys.length === 0 ? (
            <p>Aucune clé {ENVIRONMENT_LABEL[environment]}.</p>
          ) : (
            <Table
              noCaption
              headers={['Nom', 'Créée le', 'Dernière utilisation', 'Action']}
              data={keys.map((key) => [
                key.name,
                <DateCell key="created" value={key.created_at} />,
                key.last_used_at ? (
                  <DateCell key="used" value={key.last_used_at} />
                ) : (
                  'Aucune utilisation enregistrée'
                ),
                <Button
                  key="delete"
                  priority="tertiary"
                  size="small"
                  type="button"
                  disabled={!canAct}
                  onClick={() => askToDelete(key)}
                >
                  Supprimer
                </Button>,
              ])}
            />
          )}

          <form onSubmit={createKey}>
            <Input
              label={`Nom de la nouvelle clé ${ENVIRONMENT_LABEL[environment]}`}
              hintText="Par exemple, le nom de l'outil qui l'utilisera"
              state={nameError ? 'error' : 'default'}
              stateRelatedMessage={nameError ?? undefined}
              nativeInputProps={{
                required: true,
                maxLength: 100,
                value: name,
                onChange: (e) => setName(e.target.value),
              }}
            />
            <Button type="submit" disabled={!canAct}>
              Créer une clé
            </Button>
          </form>
        </>
      )}

      <deleteModal.Component
        title="Supprimer cette clé ?"
        buttons={[
          { children: 'Annuler', priority: 'secondary' },
          {
            children: 'Supprimer la clé',
            onClick: deleteKey,
            doClosesModal: false,
            disabled: !canAct,
          },
        ]}
      >
        <p>
          La clé {keyToDelete?.name} cessera aussitôt de fonctionner pour tous
          les outils qui l&apos;utilisent.
        </p>
      </deleteModal.Component>
    </>
  );
}
