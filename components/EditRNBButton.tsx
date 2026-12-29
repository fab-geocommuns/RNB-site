'use client';

// Routes
import { usePathname, useSearchParams } from 'next/navigation';

type Props = {
  // Set by the DSFR `Header`, different in the burger menu
  id?: string;
};

export default function EditRNBButton({ id }: Props) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const cleanedSearchParams = new URLSearchParams(searchParams.toString());
  cleanedSearchParams.delete('extra_layers');
  let editUrl = '/edition';
  if (pathname === '/carte') {
    editUrl = `/edition?${cleanedSearchParams.toString()}`;
  }

  // Not the DSFR `Button`: it renders a Next link, which would drop the full
  // page load between the two maps, kept by "Quitter l'édition" too
  return (
    <a id={id} href={editUrl} className="fr-btn fr-icon-edit-line">
      Éditer le RNB
    </a>
  );
}
