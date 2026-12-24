import { Notice } from '@codegouvfr/react-dsfr/Notice';

export default function MfaAnnouncement() {
  return (
    <Notice
      isClosable
      title="À partir du 15 janvier 2027,"
      description="la double authentification devient obligatoire pour tous les comptes RNB."
      link={{
        text: "L'activer dès maintenant",
        linkProps: {
          href: '/mon-compte/securite',
          title: "L'activer dès maintenant - nouvelle fenêtre",
        },
      }}
    />
  );
}
