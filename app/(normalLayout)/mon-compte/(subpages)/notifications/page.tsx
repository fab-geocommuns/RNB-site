import NotificationPreferences from './NotificationPreferences';
import pageTitle from '@/utils/pageTitle';
import { createSessionRnbApi, requireSession } from '@/utils/serverSession';

export const metadata = pageTitle('Mon compte');

export default async function Page() {
  const session = await requireSession('/mon-compte/notifications');

  const rnbApi = await createSessionRnbApi('/mon-compte/notifications');
  const { subscribed } = await rnbApi.get<{ subscribed: unknown }>(
    '/notifications/preferences/',
  );
  if (typeof subscribed !== 'boolean') {
    throw new Error(
      'GET notifications/preferences returned no subscribed flag',
    );
  }

  return (
    <>
      <h1>Notifications</h1>
      <NotificationPreferences
        key={session.username}
        account={session.username}
        initialSubscribed={subscribed}
      />
    </>
  );
}
