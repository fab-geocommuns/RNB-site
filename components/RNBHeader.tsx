'use client';

// Comps
import { Header, type HeaderProps } from '@codegouvfr/react-dsfr/Header';
import { Badge } from '@codegouvfr/react-dsfr/Badge';
import newNav from '@/components/header/newNav';
import AccountMenu from '@/components/header/AccountMenu';
import styles from '@/styles/accountMenu.module.scss';

// Auth
import { useSession } from 'next-auth/react';

// Routes
import { usePathname, useSearchParams } from 'next/navigation';

// Logo
import logo from '@/public/images/logo.png';
import EditRNBButton from './EditRNBButton';
import MfaAnnouncement from './MfaAnnouncement';
import NewsletterModal from './home/NewsletterModal';
import SkipLinks, { headerId } from './SkipLinks';

type Props = {
  withNavigation?: boolean;
};

// These pages carry their own announcement, `MfaAuthAnnouncement`
const PAGES_WITHOUT_MFA_BANNER = ['/connexion', '/inscription'];

export default function RNBHeader({ withNavigation = true }: Props) {
  const { data: session } = useSession();

  const pathname = usePathname();
  const searchParams = useSearchParams();
  const cleanedSearchParams = new URLSearchParams(searchParams.toString());
  cleanedSearchParams.delete('extra_layers');

  const nav = newNav(pathname);

  const enableEditionMode =
    process.env.NEXT_PUBLIC_ENABLE_EDITION_MODE === 'true';

  // Computed during render, not in an effect, so that the server sends the
  // header matching the session
  const isEditionPage = pathname === '/edition';
  const quickActions: (HeaderProps.QuickAccessItem | React.JSX.Element)[] = [];

  // Show some quick actions depending on the current page
  if (isEditionPage) {
    // Back to the map, at the same place
    const mapUrl = `/carte?${cleanedSearchParams.toString()}`;
    quickActions.push({
      iconId: 'fr-icon-arrow-left-line',
      linkProps: {
        href: mapUrl,
        onClick: (e: React.MouseEvent) => {
          e.preventDefault();
          window.location.href = mapUrl;
        },
      },
      text: "Quitter l'édition",
    });

    // Edition guide
    quickActions.push({
      iconId: 'fr-icon-book-2-line',
      linkProps: {
        href: '/guide',
        target: '_blank',
        rel: 'noopener',
        title: "Guide d'édition - nouvelle fenêtre",
      },
      text: "Guide d'édition",
    });
  } else if (enableEditionMode) {
    // Go to Edition
    quickActions.push(<EditRNBButton />);
  }

  // Show some quick actions depending on the login status
  if (session) {
    quickActions.push(
      <AccountMenu
        username={session.username}
        authProvider={session.authProvider}
      />,
    );
  } else {
    const search = searchParams.toString();
    const currentUrl = search ? `${pathname}?${search}` : pathname;
    quickActions.push(
      {
        iconId: 'fr-icon-account-circle-line',
        linkProps: {
          href: `/connexion?redirect=${encodeURIComponent(currentUrl)}`,
        },
        text: 'Se connecter',
      },
      {
        iconId: 'fr-icon-add-circle-fill',
        linkProps: {
          href: '/inscription',
        },
        text: "S'inscrire",
      },
    );
  }

  const title = isEditionPage ? (
    <>
      Référentiel National des Bâtiments
      <br />
      <Badge as="span" noIcon severity="info" small>
        Mode Édition
      </Badge>
    </>
  ) : (
    'Référentiel National des Bâtiments'
  );

  return (
    <>
      <NewsletterModal />
      <SkipLinks withNavigation={withNavigation} />
      <Header
        id={headerId}
        brandTop={
          <>
            République
            <br />
            Française
          </>
        }
        serviceTitle={title}
        navigation={withNavigation && nav}
        homeLinkProps={{
          href: '/',
          title: 'Accueil RNB',
        }}
        operatorLogo={{
          alt: 'Référentiel National des Bâtiments',
          imgUrl: logo.src,
          orientation: 'vertical',
        }}
        quickAccessItems={quickActions}
        classes={{ brandTop: styles.brandTop }}
      />
      {!PAGES_WITHOUT_MFA_BANNER.includes(pathname) && (
        <MfaAnnouncement
          isFullscreenPage={!withNavigation || pathname === '/carte'}
        />
      )}
    </>
  );
}
