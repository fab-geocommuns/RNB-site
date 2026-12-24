import { Metadata } from 'next';

import { PageNotFound } from '@/components/ErrorPage';

export const metadata: Metadata = {
  title: 'Page non trouvée | RNB',
};

// Catches notFound() thrown by a page of this group (e.g. the history of an
// unknown building): the header comes from the group layout, the root
// not-found would add a second one.
export default function NotFound() {
  return <PageNotFound />;
}
