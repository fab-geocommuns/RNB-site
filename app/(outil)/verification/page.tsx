import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import pageTitle from '@/utils/pageTitle';
import { auth } from '@/app/api/auth/[...nextauth]/auth';
import { canAccessVerification } from '@/utils/verification/access';
import VerificationWorkspace from '@/components/verification/VerificationWorkspace';

// Outil interne : vérifier à l'œil une liste de bâtiments importée depuis un
// CSV (colonne rnb_id). Rien n'est écrit côté API, les verdicts restent dans
// le navigateur jusqu'à l'export.
//
// Réservé à l'équipe RNB : pour les autres, connectés ou non, la page
// n'existe pas (404), titre compris. Contrôle côté serveur, sur la session
// signée.
async function hasAccess() {
  const session = await auth();
  return canAccessVerification(session?.groups);
}

export async function generateMetadata(): Promise<Metadata> {
  const robots = { index: false, follow: false };
  if (!(await hasAccess())) return { title: 'Page non trouvée | RNB', robots };
  return pageTitle('Vérification de bâtiments', { robots });
}

export default async function VerificationPage() {
  if (!(await hasAccess())) notFound();
  return <VerificationWorkspace />;
}
