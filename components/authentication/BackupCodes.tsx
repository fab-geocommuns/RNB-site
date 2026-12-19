import { Alert } from '@codegouvfr/react-dsfr/Alert';

import CopyButton from '@/components/CopyButton';

const KEEP_CODES_WARNING =
  "Conservez ces codes de secours en lieu sûr. Chacun permet une seule connexion si vous n'avez plus accès à votre application. Ils ne seront plus affichés.";

export default function BackupCodes({ codes }: { codes: string[] }) {
  const backupCodes = codes.join('\n');

  return (
    <>
      <Alert
        className="fr-mb-3w"
        description={KEEP_CODES_WARNING}
        severity="warning"
        small
        closable={false}
      />
      <pre data-testid="backup-codes" style={{ columns: 2, maxWidth: '20rem' }}>
        {backupCodes}
      </pre>
      <div className="fr-mb-3w">
        <CopyButton
          valueToCopy={backupCodes}
          label="Copier les codes"
          okMsg="Codes copiés"
        />
      </div>
    </>
  );
}
