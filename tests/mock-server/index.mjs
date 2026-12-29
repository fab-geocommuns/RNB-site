#!/usr/bin/env node
/**
 * Minimal HTTP server for Playwright e2e tests.
 *
 * Next.js does some fetches *server-side* (e.g. `getDatabases` for the home
 * page, the Ghost CMS calls for the blog teaser). Playwright's `page.route`
 * only sees browser-side traffic, so it can't intercept those.
 *
 * This server provides empty / harmless defaults so the dev server can render
 * pages without depending on staging. Per-test browser-side stubs are still
 * driven by the `HttpMocker` fixture.
 */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

// Historique servi au rendu serveur de /batiments/<id>/historique (cf.
// tests/history.spec.ts).
const HISTORY = JSON.parse(
  readFileSync(new URL('../fixtures/data/history.json', import.meta.url)),
);

// GET /auth/mfa/status/ answers, per session id, set through POST /__mfa-status
const mfaStatusSetByTests = new Map();

// Logins of `ENROLLED_BY_TESTS` ask for a code once a test has confirmed its
// enrollment, through POST /__mfa-enrolled { enrolled }: the confirmation
// itself is stubbed in the browser
const ENROLLED_BY_TESTS = 'activation-puis-code@exemple.fr';
let enrolledByTests = false;

// GET /contributions/summaries/ fails while set, through
// POST /__contribution-summaries { fail: true }
let contributionSummariesFail = false;

// GET /auth/users/me/sandbox_api_keys/ answers 502 for these session ids, set
// through POST /__sandbox-api-keys { sessionId, fail }
const sandboxKeysFailingSessions = new Set();

// Session id the API refuses: expired or closed elsewhere (401)
const CLOSED_SESSION = 'Token session_fermee';
// Session ids closed by a test through POST /__close-session, as the
// confirmation of an enrollment does: it is stubbed in the browser
const sessionsClosedByTests = new Set();
// Session id whose check, sign-out and ProConnect sign-out address the API
// answers late: the site must not wait for them
const SLOW_SESSION = 'Token session_lente';
const SLOW_SESSION_DELAY_MS = 10_000;

// Calls received on /api/alpha, read through GET /__requests (method, path,
// query and headers) and cleared by DELETE /__requests
let receivedRequests = [];

const PORT = Number(process.env.MOCK_SERVER_PORT || 8001);
const HOST = process.env.MOCK_SERVER_HOST || '127.0.0.1';
console.log(`[mock-server] starting on ${HOST}:${PORT} (pid=${process.pid})`);

const json = (res, status, body) => {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(body));
};

// « Participer au RNB » section of the home page and its details page
// (/activite).
// Chosen to show the edge cases: no new organization over 7 days (no delta), a
// 1-row ranking (its card is hidden), an organization with a short name (the
// full name in a tooltip) or without
const gironde = { code: '33', name: 'Gironde' };
const CONTRIBUTION_SUMMARY = {
  updated_at: '2026-10-15T14:10:00+02:00',
  window_days: 30,
  cities: { total: 1248, new: 12 },
  organizations: { total: 86, new: 5 },
  contributions: { total: 520 },
  top: {
    users: [
      {
        username: 'contributrice_test',
        organization: 'Mairie Test',
        organization_short_name: null,
        count: 800,
      },
    ],
    organizations: [
      { name: 'Commune de Talence', short_name: null, count: 42 },
      {
        name: 'Syndicat intercommunal SIG',
        short_name: 'Syndicat SIG',
        count: 18,
      },
    ],
    cities: [
      {
        insee_code: '28158',
        name: 'Fresnay-l’Évêque',
        department: { code: '28', name: 'Eure-et-Loir' },
        count: 9,
      },
      { insee_code: '33522', name: 'Talence', department: gironde, count: 7 },
      {
        insee_code: '73311',
        name: 'Verrens-Arvey',
        department: { code: '73', name: 'Savoie' },
        count: 5,
      },
    ],
  },
  newcomers: { users: [{ username: 'nouvelle_contributrice' }] },
};

const server = createServer((req, res) => {
  const { method, url } = req;
  const u = new URL(url, `http://localhost:${PORT}`);
  const path = u.pathname;

  if (process.env.MOCK_SERVER_VERBOSE) {
    console.log(`[mock-server] ${method} ${u.pathname}${u.search}`);
  }

  if (path === '/__health') {
    return json(res, 200, { ok: true });
  }
  if (path === '/__requests') {
    if (method === 'DELETE') receivedRequests = [];
    return json(res, 200, receivedRequests);
  }
  if (path.startsWith('/api/alpha/')) {
    receivedRequests.push({
      method,
      path,
      query: Object.fromEntries(u.searchParams),
      headers: req.headers,
    });
  }
  // Lets a test change the MFA status of its own token, as another session would
  if (method === 'POST' && path === '/__mfa-status') {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      const { sessionId, configured } = JSON.parse(raw || '{}');
      mfaStatusSetByTests.set(`Token ${sessionId}`, configured);
      json(res, 200, {});
    });
    return;
  }

  if (method === 'POST' && path === '/__close-session') {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      sessionsClosedByTests.add(`Token ${JSON.parse(raw).sessionId}`);
      json(res, 200, {});
    });
    return;
  }

  if (method === 'POST' && path === '/__mfa-enrolled') {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      enrolledByTests = !!JSON.parse(raw || '{}').enrolled;
      json(res, 200, {});
    });
    return;
  }

  if (method === 'POST' && path === '/__contribution-summaries') {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      contributionSummariesFail = !!JSON.parse(raw || '{}').fail;
      json(res, 200, {});
    });
    return;
  }

  if (method === 'POST' && path === '/__sandbox-api-keys') {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      const { sessionId, fail } = JSON.parse(raw || '{}');
      if (fail) sandboxKeysFailingSessions.add(`Token ${sessionId}`);
      else sandboxKeysFailingSessions.delete(`Token ${sessionId}`);
      json(res, 200, {});
    });
    return;
  }

  // RNB API
  if (method === 'GET' && path === '/api/alpha/diffusion_databases') {
    return json(res, 200, []);
  }
  // Server-side fetch of /batiments/[id]/historique: simulates an API failure
  if (method === 'GET' && path === '/api/alpha/buildings/ERREURAPI/history/') {
    return json(res, 500, { detail: 'Internal error (mock).' });
  }
  if (
    method === 'GET' &&
    path === `/api/alpha/buildings/${HISTORY[0].rnb_id}/history/`
  ) {
    return json(res, 200, HISTORY);
  }
  if (method === 'GET' && path === '/api/alpha/contributions/summaries/') {
    if (contributionSummariesFail) {
      return json(res, 500, { detail: 'Internal error (mock).' });
    }
    // the 7-day window: fewer cities, another newcomer; the whole period:
    // more of everything, its own newcomer
    const summaries = {
      30: CONTRIBUTION_SUMMARY,
      7: {
        ...CONTRIBUTION_SUMMARY,
        window_days: 7,
        cities: { total: 40, new: 3 },
        organizations: { total: 20, new: 0 },
        contributions: { total: 140 },
        top: {
          ...CONTRIBUTION_SUMMARY.top,
          cities: CONTRIBUTION_SUMMARY.top.cities.map((c) => ({
            ...c,
            count: 1,
          })),
        },
        newcomers: { users: [{ username: 'nouvelle_contributrice_7j' }] },
      },
      all: {
        ...CONTRIBUTION_SUMMARY,
        window_days: null,
        cities: { total: 17126, new: 17126 },
        organizations: { total: 200, new: 200 },
        contributions: { total: 888625 },
        newcomers: { users: [{ username: 'derniere_arrivee' }] },
      },
    };
    return json(res, 200, {
      summaries: [summaries[7], summaries[30], summaries.all],
    });
  }
  if (method === 'GET' && path === '/api/alpha/contributions/rankings/') {
    // the full lists: more contributors than the top of the summary over 30
    // days, the cities capped at 100 over the whole period
    const { users, organizations, cities } = CONTRIBUTION_SUMMARY.top;
    const period = (window_days, rankings) => ({
      updated_at: CONTRIBUTION_SUMMARY.updated_at,
      window_days,
      since: window_days === null ? null : '2026-09-15T14:10:00+02:00',
      users,
      organizations,
      cities,
      ...rankings,
    });
    const moreUsers = Array.from({ length: 11 }, (_, i) => ({
      username: `contributeur_${i + 1}`,
      organization: null,
      count: 11 - i,
    }));
    const manyCities = Array.from({ length: 100 }, (_, i) => ({
      insee_code: String(33001 + i),
      name: `Commune ${i + 1}`,
      department: gironde,
      count: 100 - i,
    }));
    return json(res, 200, {
      rankings: [
        period(7, {
          cities: cities.map((c) => ({ ...c, count: 1 })),
        }),
        period(30, { users: [...users, ...moreUsers] }),
        period(null, { cities: manyCities }),
      ],
    });
  }
  if (method === 'GET' && path.startsWith('/api/alpha/buildings/')) {
    return json(res, 404, { detail: 'Not found (mock).' });
  }
  if (method === 'POST' && path === '/api/alpha/notifications/unsubscribe/') {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      const { token } = JSON.parse(raw || '{}');
      if (token === 'jeton-valide') {
        return json(res, 200, { email: 'auteur@exemple.fr' });
      }
      json(res, 400, { token: ['Lien de désinscription invalide.'] });
    });
    return;
  }
  if (method === 'POST' && path === '/api/alpha/auth/pro_connect/exchange/') {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      const { code } = JSON.parse(raw || '{}');
      if (code === 'code-valide') {
        return json(res, 200, {
          id: 42,
          token: 'jeton-proconnect',
          username: 'agent-proconnect',
          groups: ['Contributors', 'Admins'],
        });
      }
      // Login codes returned by /auth/mfa/confirm/ (cf. tests/login-mfa.spec.ts)
      if (code === 'code-enrolement') {
        return json(res, 200, {
          id: 7,
          token: 'jeton-enrole',
          username: 'enrole',
          groups: ['Contributors'],
        });
      }
      if (code === 'code-enrolement-suggere') {
        return json(res, 200, {
          id: 12,
          token: 'jeton-renouvele',
          username: 'enrolement-suggere',
          groups: ['Contributors'],
        });
      }
      json(res, 400, { error: 'invalid_code' });
    });
    return;
  }
  if (method === 'GET' && path === '/api/alpha/auth/pro_connect/logout/') {
    // Like the backend: an address outside the allowlist is refused
    if (u.searchParams.has('post_logout_redirect_uri')) {
      return json(res, 400, { error: 'invalid_redirect_uri' });
    }
    if (sessionsClosedByTests.has(req.headers.authorization)) {
      return json(res, 401, { detail: 'Token non valide.' });
    }
    const redirectToProConnect = () => {
      res.writeHead(302, {
        Location:
          'https://proconnect.example/logout?id_token_hint=jeton-id&state=etat',
      });
      res.end();
    };
    if (req.headers.authorization === SLOW_SESSION) {
      setTimeout(redirectToProConnect, SLOW_SESSION_DELAY_MS);
      return;
    }
    return redirectToProConnect();
  }
  // Login from next-auth `authorize` (cf. tests/login-mfa.spec.ts): the
  // outcome depends on the account, the code is checked for `mfa@exemple.fr`
  // (`429429` hits the rate limit, `500500` a server error).
  if (method === 'POST' && path === '/api/alpha/login/') {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      const body = JSON.parse(raw || '{}');
      const { username, password, otp } = body;
      const user = {
        id: 12,
        token: 'jeton-connexion',
        username: String(username).split('@')[0],
        groups: ['Contributors'],
      };
      const mfaError = ({ error, detail }) => json(res, 401, { error, detail });
      const throttled = () =>
        json(res, 429, {
          detail: 'Requête limitée. Expected available in 60 seconds.',
        });
      // Only the login fields reach the API, not next-auth's own ones
      const onlyLoginFields = Object.keys(body).every((field) =>
        ['username', 'password', 'otp'].includes(field),
      );

      if (password === 'mot-de-passe' && onlyLoginFields) {
        if (username === 'trop-de-tentatives@exemple.fr') return throttled();
        if (username === 'sans-mfa@exemple.fr') return json(res, 200, user);
        if (username === 'enrolement-suggere@exemple.fr') {
          return json(res, 200, { ...user, mfa_setup_suggested: true });
        }
        // Suggested enrollment, answered without a username
        if (/^sans-nom-\w+@exemple\.fr$/.test(username)) {
          const { username: _, ...userWithoutName } = user;
          return json(res, 200, {
            ...userWithoutName,
            mfa_setup_suggested: true,
          });
        }
        if (
          username === 'enrolement-obligatoire@exemple.fr' ||
          (username === ENROLLED_BY_TESTS && !enrolledByTests)
        ) {
          return mfaError({
            error: 'mfa_setup_required',
            detail:
              "Configurez une application d'authentification pour vous connecter.",
          });
        }
        if (username === 'mfa@exemple.fr' || username === ENROLLED_BY_TESTS) {
          if (!otp) {
            return mfaError({
              error: 'mfa_required',
              detail: "Code d'authentification requis.",
            });
          }
          if (otp === '123456' || otp === 'k3m7qz2a') {
            return json(res, 200, user);
          }
          if (otp === '429429') return throttled();
          if (otp === '500500') return json(res, 500, { detail: 'Erreur' });
          return mfaError({
            error: 'mfa_invalid',
            detail:
              "Code d'authentification invalide ou expiré. Patientez quelques secondes avant de réessayer.",
          });
        }
      }
      json(res, 400, {
        non_field_errors: [
          "Impossible de se connecter avec les informations d'identification fournies.",
        ],
      });
    });
    return;
  }
  if (path === '/api/alpha/notifications/preferences/') {
    if (req.headers.authorization === CLOSED_SESSION) {
      return json(res, 401, { detail: 'Token non valide.' });
    }
    if (method === 'GET') return json(res, 200, { subscribed: true });
    if (method === 'PUT') {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        json(res, 200, { subscribed: !!JSON.parse(raw || '{}').subscribed });
      });
      return;
    }
  }
  // Daily check of the API session by the site (next-auth `jwt` callback)
  if (method === 'GET' && path === '/api/alpha/auth/session/') {
    if (req.headers.authorization === CLOSED_SESSION) {
      return json(res, 401, { detail: 'Token non valide.' });
    }
    if (req.headers.authorization === SLOW_SESSION) {
      setTimeout(() => {
        res.writeHead(204);
        res.end();
      }, SLOW_SESSION_DELAY_MS);
      return;
    }
    res.writeHead(204);
    return res.end();
  }
  // Server-side reads of /mon-compte/cles-api (cf. tests/api-keys.spec.ts)
  if (method === 'GET' && path === '/api/alpha/auth/users/me/api_keys/') {
    return json(res, 200, [
      {
        id: 1,
        name: 'Clé historique',
        created_at: '2024-03-01T10:00:00Z',
        last_used_at: null,
      },
      {
        id: 2,
        name: 'Script FME',
        created_at: '2026-11-02T09:00:00Z',
        last_used_at: '2026-12-10T08:00:00Z',
      },
    ]);
  }
  if (
    method === 'GET' &&
    path === '/api/alpha/auth/users/me/sandbox_api_keys/'
  ) {
    if (
      req.headers.authorization === 'Token session_bac_a_sable_en_panne' ||
      sandboxKeysFailingSessions.has(req.headers.authorization)
    ) {
      return json(res, 502, { detail: 'Bac à sable indisponible.' });
    }
    if (req.headers.authorization === 'Token session_sans_compte_bac_a_sable') {
      return json(res, 404, { error: 'no_sandbox_account' });
    }
    return json(res, 200, [
      {
        id: 5,
        name: 'Essais QGIS',
        created_at: '2026-10-20T14:00:00Z',
        last_used_at: null,
      },
    ]);
  }
  // Password reset by email link (cf. tests/api-keys.spec.ts)
  if (
    method === 'PATCH' &&
    path === '/api/alpha/auth/change_password/MTI%3D/jeton-de-reinitialisation'
  ) {
    res.writeHead(204);
    return res.end();
  }
  // Sign-out of the site (next-auth `events.signOut`)
  if (method === 'POST' && path === '/api/alpha/auth/logout/') {
    if (req.headers.authorization === SLOW_SESSION) {
      setTimeout(() => {
        res.writeHead(204);
        res.end();
      }, SLOW_SESSION_DELAY_MS);
      return;
    }
    res.writeHead(204);
    return res.end();
  }
  // Server-side read of /mon-compte/securite (cf. tests/mfa-security.spec.ts):
  // `jeton-enrole` is the token of an account that has just activated it,
  // `jeton-etat-illisible` gets a body without the flags,
  // `jeton-mot-de-passe-inconnu` one without `has_password`,
  // `jeton-proconnect` is the token of an account without a password
  if (method === 'GET' && path === '/api/alpha/auth/mfa/status/') {
    if (req.headers.authorization === 'Token jeton-etat-illisible') {
      return json(res, 200, {});
    }
    const configured =
      mfaStatusSetByTests.get(req.headers.authorization) ??
      {
        'Token jeton-mfa': true,
        'Token jeton-enrole': true,
        'Token jeton-sans-application': false,
        'Token jeton-mot-de-passe-inconnu': false,
        'Token jeton-proconnect': false,
      }[req.headers.authorization];
    if (configured === undefined) {
      return json(res, 401, { detail: 'Token invalide.' });
    }
    if (req.headers.authorization === 'Token jeton-mot-de-passe-inconnu') {
      return json(res, 200, { configured });
    }
    return json(res, 200, {
      configured,
      has_password: req.headers.authorization !== 'Token jeton-proconnect',
    });
  }

  // Ghost CMS — only used at SSR for the home page. The Ghost client hits
  // `{NEXT_GHOST_API_URL}/ghost/api/{version}/content/{resource}`.
  if (path.startsWith('/ghost/api/')) {
    // Blog article: no article exists, erreur-ghost simulates a Ghost outage
    if (path.includes('/posts/slug/')) {
      if (path.includes('/posts/slug/erreur-ghost/')) {
        return json(res, 500, { errors: [{ message: 'mock-server' }] });
      }
      // 404 without a Ghost body: misconfigured Ghost URL or path
      if (path.includes('/posts/slug/ghost-mal-configure/')) {
        return json(res, 404, { error: 'mock-server' });
      }
      return json(res, 404, { errors: [{ type: 'NotFoundError' }] });
    }
    if (path.includes('/posts/')) return json(res, 200, { posts: [] });
    if (path.includes('/pages/')) return json(res, 200, { pages: [] });
    return json(res, 200, {});
  }

  // Default: 404 — visible in dev logs so unhandled routes surface.
  json(res, 404, { error: `mock-server: unhandled ${method} ${path}` });
});

server.listen(PORT, HOST, () => {
  console.log(`[mock-server] listening on http://${HOST}:${PORT}`);
});

server.on('error', (err) => {
  console.error(`[mock-server] failed to listen on ${HOST}:${PORT}:`, err);
  process.exit(1);
});
