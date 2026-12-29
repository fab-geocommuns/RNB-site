'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { ACCOUNT_PAGES } from '@/components/header/accountPages';
import styles from '@/styles/accountMenu.module.scss';
import { signOutUser } from '@/utils/signOutUser';

type Props = {
  // Set by the DSFR `Header`, different in the burger menu
  id?: string;
  username?: string;
  authProvider?: string;
};

export default function AccountMenu({ id, username, authProvider }: Props) {
  const pathname = usePathname();
  const menuId = `menu-${id}`;

  return (
    <nav className={`fr-nav ${styles.accountMenu}`} aria-label="Mon compte">
      <div className="fr-nav__item">
        {/* The DSFR script owns the open state: keep these attributes constant */}
        <button
          id={id}
          type="button"
          aria-expanded={false}
          aria-controls={menuId}
          data-testid="my-account-button"
          className={`fr-btn fr-nav__btn fr-icon-account-circle-line ${styles.toggle}`}
        >
          Mon compte
        </button>
        <div id={menuId} className={`fr-collapse fr-menu ${styles.menu}`}>
          <ul className={`fr-menu__list ${styles.list}`}>
            <li className={styles.user}>
              Connecté en tant que <strong>{username}</strong>
            </li>
            {ACCOUNT_PAGES.map(({ href, text, iconId }) => (
              <li key={href}>
                <Link
                  href={href}
                  className={`fr-nav__link ${styles.link}`}
                  aria-current={pathname === href ? 'page' : undefined}
                >
                  <span
                    className={`${iconId} fr-icon--sm ${styles.icon}`}
                    aria-hidden="true"
                  />
                  {text}
                </Link>
              </li>
            ))}
            <li className={styles.signOut}>
              <button
                type="button"
                className={`fr-nav__link ${styles.link}`}
                onClick={() => signOutUser(authProvider)}
              >
                <span
                  className={`fr-icon-logout-box-r-line fr-icon--sm ${styles.icon}`}
                  aria-hidden="true"
                />
                Se déconnecter
              </button>
            </li>
          </ul>
        </div>
      </div>
    </nav>
  );
}
