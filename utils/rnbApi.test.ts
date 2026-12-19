import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RnbApiError,
  rnbApi,
  rnbApiUrl,
  createRnbApi,
  humanizeApiError,
  SESSION_EXPIRED_MESSAGE,
} from './rnbApi';
import { UNEXPECTED_ERROR_MESSAGE } from './actionResult';

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_API_BASE', 'https://api.test/api/alpha');
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe('rnbApiUrl', () => {
  it('préfixe la base, ajoute from=site et ignore les paramètres vides', () => {
    expect(rnbApiUrl('/buildings/ABC/', { withPlots: 1, foo: undefined })).toBe(
      'https://api.test/api/alpha/buildings/ABC/?from=site&withPlots=1',
    );
  });
});

describe('humanizeApiError', () => {
  it('renvoie detail quand il existe', () => {
    expect(humanizeApiError({ detail: 'Interdit' })).toBe('Interdit');
  });

  it('liste les erreurs par champ', () => {
    expect(humanizeApiError({ rnb_ids: ['trop court', 'invalide'] })).toBe(
      'rnb_ids : trop court, invalide',
    );
  });

  it('a un message générique sans contenu affichable', () => {
    expect(humanizeApiError(null)).toBe(UNEXPECTED_ERROR_MESSAGE);
    expect(humanizeApiError('<html>502</html>')).toBe(UNEXPECTED_ERROR_MESSAGE);
  });
});

describe('rnbApiRequest', () => {
  it('sérialise le body, pose le token et parse le JSON', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ rnb_id: 'X' }), { status: 201 }),
    );

    const data = await createRnbApi({ token: 'tok' }).post(
      '/buildings/merge/',
      {
        rnb_ids: ['A', 'B'],
      },
    );

    expect(data).toEqual({ rnb_id: 'X' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.test/api/alpha/buildings/merge/?from=site');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"rnb_ids":["A","B"]}');
    expect(init.headers.get('Authorization')).toBe('Token tok');
    expect(init.headers.get('Content-Type')).toBe('application/json');
  });

  it('sérialise aussi une chaîne en JSON', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
    await rnbApi.post('/x/', 'texte');
    const [, init] = fetchMock.mock.calls[0];
    expect(init.body).toBe('"texte"');
    expect(init.headers.get('Content-Type')).toBe('application/json');
  });

  it('envoie un FormData tel quel, sans Content-Type forcé', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
    const form = new FormData();
    form.set('email', 'a@b.fr');
    await rnbApi.post('/x/', form);
    const [, init] = fetchMock.mock.calls[0];
    expect(init.body).toBe(form);
    expect(init.headers.has('Content-Type')).toBe(false);
  });

  it('garde le token du client si un appel passe token: undefined', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));
    await createRnbApi({ token: 'tok' }).get('/x/', { token: undefined });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.get('Authorization')).toBe('Token tok');
  });

  it('renvoie null sur une réponse 204', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(rnbApi.delete('/x/')).resolves.toBeNull();
  });

  it("lève une RnbApiError si un succès n'est pas du JSON", async () => {
    fetchMock.mockResolvedValue(
      new Response('<html>maintenance</html>', { status: 200 }),
    );
    await expect(rnbApi.get('/x/')).rejects.toMatchObject({
      status: 200,
      message: UNEXPECTED_ERROR_MESSAGE,
      data: '<html>maintenance</html>',
    });
  });

  it('lève une RnbApiError lisible si la réponse est en erreur', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ detail: 'Non autorisé' }), {
        status: 403,
      }),
    );

    const request = rnbApi.get('/x/');
    await expect(request).rejects.toBeInstanceOf(RnbApiError);
    await expect(request).rejects.toMatchObject({
      status: 403,
      message: 'Non autorisé',
    });
  });

  it("ne plante pas si l'erreur n'est pas du JSON", async () => {
    fetchMock.mockResolvedValue(
      new Response('<html>502</html>', { status: 502 }),
    );
    await expect(rnbApi.get('/x/')).rejects.toMatchObject({
      status: 502,
      message: UNEXPECTED_ERROR_MESSAGE,
      data: '<html>502</html>',
    });
  });
});

describe('client du relais', () => {
  it('appelle la base relative du relais sans token ni slash final', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }));

    await createRnbApi({ baseUrl: '/api/rnb' }).patch('/buildings/ABC/', {
      is_valid: true,
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/rnb/buildings/ABC?from=site');
    expect(init.headers.has('Authorization')).toBe(false);
  });
});

describe('session expirée', () => {
  const respond = (status: number, body: unknown) =>
    fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));

  it("prévient sur le 401 d'un client authentifié et lève un message de reconnexion", async () => {
    respond(401, { detail: 'Token non valide.' });
    const onSessionExpired = vi.fn();

    const request = createRnbApi({
      baseUrl: '/api/rnb',
      onSessionExpired,
    }).put('/notifications/preferences/', { subscribed: true });

    await expect(request).rejects.toMatchObject({
      status: 401,
      message: SESSION_EXPIRED_MESSAGE,
    });
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('laisse remonter ce que lève le rappel (redirect() côté serveur)', async () => {
    respond(401, { detail: 'Token non valide.' });
    const redirection = new Error('NEXT_REDIRECT');

    const request = createRnbApi({
      token: 'session_fermee',
      onSessionExpired: () => {
        throw redirection;
      },
    }).get('/x/');

    await expect(request).rejects.toBe(redirection);
  });

  it('ignore un refus MFA attendu (401 avec code d’erreur)', async () => {
    respond(401, { error: 'mfa_invalid', detail: 'Code invalide.' });
    const onSessionExpired = vi.fn();

    await expect(
      createRnbApi({ token: 'tok', onSessionExpired }).post(
        '/auth/mfa/confirm/',
        {},
      ),
    ).rejects.toMatchObject({ status: 401, message: 'Code invalide.' });
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('ignore le 401 du client public (identifiants refusés)', async () => {
    respond(401, { detail: 'Identifiants invalides.' });

    await expect(rnbApi.post('/login/', {})).rejects.toMatchObject({
      status: 401,
      message: 'Identifiants invalides.',
    });
  });

  it('ignore un 403 : connecté mais sans le droit', async () => {
    respond(403, { detail: 'Interdit' });
    const onSessionExpired = vi.fn();

    await expect(
      createRnbApi({ token: 'tok', onSessionExpired }).post('/x/', {}),
    ).rejects.toMatchObject({ status: 403 });
    expect(onSessionExpired).not.toHaveBeenCalled();
  });
});
