import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import pageTitle from '@/utils/pageTitle';
import { hasAccess } from '@/app/(outil)/verification/access';
import VerificationWorkspace from '@/components/verification/VerificationWorkspace';
import {
  TOOL_NAME,
  VIEW_TITLES,
  viewFromSlug,
} from '@/utils/verification/views';

// /verification/bati et /verification/validation : une URL par vue. Le
// passage d'une vue à l'autre se fait dans la page, sans rechargement.
type Props = { params: Promise<{ vue: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const robots = { index: false, follow: false };
  const view = viewFromSlug((await params).vue);
  if (!view || !(await hasAccess())) {
    return { title: 'Page non trouvée | RNB', robots };
  }
  return pageTitle(`${VIEW_TITLES[view]} · ${TOOL_NAME}`, {
    robots,
  });
}

export default async function VerificationViewPage({ params }: Props) {
  const view = viewFromSlug((await params).vue);
  if (!view || !(await hasAccess())) notFound();
  return <VerificationWorkspace />;
}
