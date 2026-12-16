import { afterEach, describe, expect, it, vi } from 'vitest';
import { lookup } from '@/components/verification/useBuildingAddresses';

afterEach(() => vi.unstubAllGlobals());

const signal = new AbortController().signal;

describe('recherche BAN d’une adresse liée', () => {
  it('ne dit « absente » que sur un 404', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 404 })),
    );
    expect((await lookup('X', signal)).status).toBe('missing');
  });

  it('distingue une BAN indisponible (503) d’une adresse absente', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 503 })),
    );
    expect((await lookup('X', signal)).status).toBe('error');
  });

  it('distingue une erreur réseau d’une adresse absente', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    expect((await lookup('X', signal)).status).toBe('error');
  });

  it('renvoie le détail quand l’adresse existe', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ certifie: true })),
    );
    expect(await lookup('X', signal)).toEqual({
      status: 'found',
      detail: { certifie: true },
    });
  });
});
