import { describe, it, expect, vi, afterEach } from 'vitest';
import type { RootState } from '../store';
import { selectCutPreview } from './edition-selector';
import * as split from '@/utils/splitPolygonByLines';

const stateWith = (cutLines: { geometry: GeoJSON.LineString }[]): RootState =>
  ({
    edition: {
      split: {
        candidateShape: {
          type: 'Polygon',
          coordinates: [
            [
              [0, 0],
              [10, 0],
              [10, 10],
              [0, 10],
              [0, 0],
            ],
          ],
        },
        cutLines,
      },
    },
  }) as unknown as RootState;

describe('selectCutPreview', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renvoie la découpe calculée', () => {
    const result = selectCutPreview(
      stateWith([
        {
          geometry: {
            type: 'LineString',
            coordinates: [
              [5, -1],
              [5, 11],
            ],
          },
        },
      ]),
    );
    expect(result).toHaveLength(2);
  });

  it('renvoie null au lieu de planter quand le calcul lève une erreur', () => {
    vi.spyOn(split, 'splitPolygonByLines').mockImplementation(() => {
      throw new Error(
        'Each LinearRing of a Polygon must have 4 or more Positions.',
      );
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const state = stateWith([
      {
        geometry: {
          type: 'LineString',
          coordinates: [
            [4, -1],
            [4, 11],
          ],
        },
      },
    ]);

    expect(() => selectCutPreview(state)).not.toThrow();
    expect(selectCutPreview(state)).toBeNull();
  });
});
