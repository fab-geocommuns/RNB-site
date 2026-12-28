import pageTitle from '@/utils/pageTitle';
import { requireSession } from '@/utils/serverSession';
import EditionClient from './EditionClient';

export const metadata = pageTitle("Carte d'édition");

export default async function EditionPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const v of [value ?? []].flat()) query.append(key, v);
  }
  const search = query.toString();
  const current = search ? `/edition?${search}` : '/edition';

  // Redirected before rendering: a visitor does not download the map code
  await requireSession(current);

  return <EditionClient />;
}
