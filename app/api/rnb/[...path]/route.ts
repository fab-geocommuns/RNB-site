import { NextRequest } from 'next/server';
import {
  isSameOriginRequest,
  RELAY_ACCOUNT_HEADER,
  relayAccountHeaderValue,
  relayedApiPath,
} from '@/utils/apiRelay';
import { getSessionOwner } from '@/utils/serverSession';

export const dynamic = 'force-dynamic';

const siteOrigin = () => {
  const url = process.env.NEXTAUTH_URL;
  return url ? new URL(url).origin : null;
};

// Relays an authenticated call of the browser to RNB-coeur with the session
// id, and the contributor's IP for the call log, throttles and IP blocking.
async function relay(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const sameOrigin = isSameOriginRequest({
    secFetchSite: request.headers.get('sec-fetch-site'),
    origin: request.headers.get('origin'),
    siteOrigin: siteOrigin(),
  });
  if (!sameOrigin) {
    return Response.json({ detail: 'Requête refusée.' }, { status: 403 });
  }

  const apiPath = relayedApiPath({
    method: request.method,
    segments: (await params).path,
  });
  if (!apiPath) {
    return Response.json({ detail: 'Introuvable.' }, { status: 404 });
  }

  const owner = await getSessionOwner();
  if (!owner) {
    return Response.json({ detail: 'Aucune session.' }, { status: 401 });
  }
  // The page then reads the session it now has (cf. the session expired route)
  if (
    request.headers.get(RELAY_ACCOUNT_HEADER) !==
    relayAccountHeaderValue(owner.username)
  ) {
    return Response.json(
      { detail: 'Session remplacée par une autre connexion.' },
      { status: 401 },
    );
  }
  const { sessionId } = owner;

  const url = new URL(`${process.env.NEXT_PUBLIC_API_BASE}${apiPath}`);
  request.nextUrl.searchParams.forEach((value, key) =>
    url.searchParams.append(key, value),
  );
  url.searchParams.set('from', 'site');

  const headers = new Headers({ Authorization: `Token ${sessionId}` });
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('Content-Type', contentType);
  // Set by Vercel to the client's public IP, which it does not let the client forge
  const clientIp = request.headers.get('x-real-ip');
  if (clientIp) headers.set('X-Site-Client-IP', clientIp);
  // Unset in local dev: the API then ignores the client IP header
  const proxySecret = process.env.SITE_PROXY_SECRET;
  if (proxySecret) headers.set('X-Site-Proxy-Secret', proxySecret);

  const hasBody = request.method !== 'GET' && request.method !== 'DELETE';
  const upstream = await fetch(url, {
    method: request.method,
    headers,
    body: hasBody ? await request.arrayBuffer() : undefined,
    cache: 'no-store',
  });

  const responseHeaders = new Headers();
  const upstreamContentType = upstream.headers.get('content-type');
  if (upstreamContentType) {
    responseHeaders.set('Content-Type', upstreamContentType);
  }
  return new Response(
    upstream.status === 204 ? null : await upstream.arrayBuffer(),
    { status: upstream.status, headers: responseHeaders },
  );
}

export {
  relay as GET,
  relay as POST,
  relay as PUT,
  relay as PATCH,
  relay as DELETE,
};
