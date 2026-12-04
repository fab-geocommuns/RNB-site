'use client';

// Styles
import styles from '@/styles/editRNBButton.module.scss';

// Routes
import { usePathname, useSearchParams } from 'next/navigation';

export default function EditRNBButton({ modal }: any) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const cleanedSearchParams = new URLSearchParams(searchParams.toString());
  cleanedSearchParams.delete('extra_layers');
  let editUrl = '/edition';
  if (pathname === '/carte') {
    editUrl = `/edition?${cleanedSearchParams.toString()}`;
  }

  const explainBtnClickHandler = (e: React.MouseEvent) => {
    e.preventDefault();
    modal.open();
  };

  return (
    <>
      <span className={styles.group}>
        <a
          href="#"
          className={styles.infoBtn}
          onClick={(e) => explainBtnClickHandler(e)}
          aria-label="Aide pour modifier le RNB"
        >
          <i className="fr-icon fr-icon-question-line"></i>
        </a>
        <a href={editUrl} className={styles.editBtn}>
          Modifier le RNB
        </a>
      </span>
    </>
  );
}
