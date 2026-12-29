import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import pageTitle from '@/utils/pageTitle';
import { hasAccess } from '@/app/(outil)/verification/access';
import VerificationWorkspace from '@/components/verification/VerificationWorkspace';
import { TOOL_NAME } from '@/utils/verification/views';

// Outil interne : vérifier à l'œil une liste de bâtiments importée depuis un
// CSV (colonne rnb_id). Rien n'est écrit côté API, les verdicts restent dans
// le navigateur jusqu'à l'export.
//
// Sans vue dans l'URL (anciens liens « /verification?q=… ») : la page
// reprend la dernière vue utilisée dans ce navigateur et passe à son URL.
export async function generateMetadata(): Promise<Metadata> {
  const robots = { index: false, follow: false };
  if (!(await hasAccess())) return { title: 'Page non trouvée | RNB', robots };
  return pageTitle(TOOL_NAME, { robots });
}

export default async function VerificationPage() {
  if (!(await hasAccess())) notFound();
  return <VerificationWorkspace />;
}
