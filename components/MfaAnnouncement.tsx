import { useDispatch, useSelector } from 'react-redux';
import { Notice } from '@codegouvfr/react-dsfr/Notice';
import { Actions, AppDispatch, RootState } from '@/stores/store';
import styles from '@/styles/mfaAnnouncement.module.scss';

type Props = {
  isFullscreenPage: boolean;
};

export default function MfaAnnouncement({ isFullscreenPage }: Props) {
  const dispatch: AppDispatch = useDispatch();
  // In the store: each layout mounts its own header, which would show it again
  const isClosed = useSelector(
    (state: RootState) => state.app.isMfaAnnouncementClosed,
  );

  return (
    <Notice
      isClosable
      isClosed={isClosed}
      onClose={() => dispatch(Actions.app.closeMfaAnnouncement())}
      className={isFullscreenPage ? styles.onFullscreenPage : undefined}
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
