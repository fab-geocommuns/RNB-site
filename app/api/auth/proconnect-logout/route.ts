import { SESSION_CHECK_TIMEOUT_MS } from '@/app/api/auth/[...nextauth]/auth';
import { getSessionId } from '@/utils/serverSession';

export async function GET() {
  const sessionId = await getSessionId();
  if (!sessionId) {
    return Response.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const res = await fetch(
    `${process.env.NEXT_PUBLIC_API_BASE}/auth/pro_connect/logout/`,
    {
      headers: { Authorization: `Token ${sessionId}` },
      redirect: 'manual',
      signal: AbortSignal.timeout(SESSION_CHECK_TIMEOUT_MS),
    },
  );
  if (res.status === 401) {
    return Response.json({ error: 'Session refused' }, { status: 401 });
  }

  const logoutUrl = res.headers.get('Location');
  if (!logoutUrl) {
    return Response.json({ error: 'Logout failed' }, { status: 502 });
  }

  return Response.json({ logout_url: logoutUrl });
}
