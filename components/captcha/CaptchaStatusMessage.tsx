import { fr } from '@codegouvfr/react-dsfr';
import Button from '@codegouvfr/react-dsfr/Button';
import { Loader } from '@/components/Loader';
import { CaptchaStatus } from './altchaVerification';

export default function CaptchaStatusMessage({
  status,
  onRetry,
}: {
  status: CaptchaStatus;
  onRetry: () => void;
}) {
  switch (status) {
    case CaptchaStatus.PENDING:
      return (
        <small
          className={fr.cx('fr-hint-text', 'fr-mt-0')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: fr.spacing('1w'),
          }}
        >
          <Loader inline />
          Vérification de votre navigateur en cours…
        </small>
      );
    case CaptchaStatus.ERROR:
      return (
        <>
          <small className={fr.cx('fr-error-text', 'fr-mt-0')}>
            La vérification du navigateur a échoué. Si le problème persiste,
            merci de contacter le support.
          </small>
          <Button
            type="button"
            size="small"
            priority="secondary"
            className={fr.cx('fr-mt-1w')}
            onClick={onRetry}
          >
            Réessayer
          </Button>
        </>
      );
    case CaptchaStatus.SOLVED:
      return (
        <small className={fr.cx('fr-valid-text', 'fr-mt-0')}>
          Vérification du navigateur réussie
        </small>
      );
  }
}
