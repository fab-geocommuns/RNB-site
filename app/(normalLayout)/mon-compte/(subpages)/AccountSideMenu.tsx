'use client';

import { SideMenu } from '@codegouvfr/react-dsfr/SideMenu';
import { usePathname } from 'next/navigation';

import { ACCOUNT_PAGES } from '@/components/header/accountPages';

export default function AccountSideMenu() {
  const pathname = usePathname();

  return (
    <SideMenu
      // `fr-unhidden-lg` makes the column a flex container: fill its width
      className="fr-col-12"
      aria-label="Pages du compte"
      align="left"
      burgerMenuButtonText="Dans cette rubrique"
      items={ACCOUNT_PAGES.map(({ href, text }) => ({
        text,
        isActive: pathname === href,
        linkProps: { href },
      }))}
    />
  );
}
