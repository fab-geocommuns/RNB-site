import { afterEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
vi.mock('@/utils/rnbApi', () => ({
  rnbApi: { get: (...a: unknown[]) => get(...a) },
}));

import { loadReport, nearbyReports } from '@/utils/verification/reports';

afterEach(() => get.mockReset());

describe('signalements proches', () => {
  const center: [number, number] = [2.3, 48.8];

  it('garde « non chargé » distinct de « aucun signalement »', () => {
    expect(nearbyReports(null, center)).toBeNull();
    expect(nearbyReports([], center)).toEqual([]);
  });

  it('ne garde que les signalements à moins de 60 m', () => {
    const near = { id: 1, status: 'pending', lon: 2.3, lat: 48.8003 };
    const far = { id: 2, status: 'pending', lon: 2.3, lat: 48.801 };
    expect(nearbyReports([near, far], center)?.map((r) => r.id)).toEqual([1]);
  });
});

describe('détail des signalements', () => {
  it('ne redemande pas un signalement déjà chargé', async () => {
    get.mockResolvedValue({ id: 7 });
    await loadReport(7);
    await loadReport(7);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('redemande après un échec', async () => {
    get.mockRejectedValueOnce(new Error('500')).mockResolvedValue({ id: 8 });
    await expect(loadReport(8)).rejects.toThrow();
    await expect(loadReport(8)).resolves.toEqual({ id: 8 });
  });
});
