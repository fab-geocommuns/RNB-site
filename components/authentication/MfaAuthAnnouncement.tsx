import { Alert } from '@codegouvfr/react-dsfr/Alert';

export default function MfaAuthAnnouncement() {
  return (
    <div className="fr-mt-3w fr-mt-md-0 fr-mb-4w fr-mx-2w fr-mx-md-0">
      <Alert
        as="h2"
        severity="info"
        title="Double authentification obligatoire à partir du 15 janvier 2027"
        description="Une vérification supplémentaire sera demandée à la connexion, avec ProConnect comme avec votre email."
      />
    </div>
  );
}
