import { describe, expect, it } from 'vitest';
import { banMapUrl, remonterLeTempsUrl } from '@/utils/verification/links';

const EIFFEL: [number, number] = [2.294481, 48.85837];

describe('liens externes', () => {
  it('centre la carte BAN par le fragment #lat_lon_zoom', () => {
    expect(banMapUrl(EIFFEL, 19)).toBe(
      'https://adresse.data.gouv.fr/carte-base-adresse-nationale#48.858370_2.294481_19.00',
    );
  });

  it('passe à Remonter le temps des identifiants de couche numériques', () => {
    const url = new URL(remonterLeTempsUrl(EIFFEL));
    // 19 = 1950-1965 à gauche, 10 = aujourd'hui à droite.
    expect(url.searchParams.get('layer1')).toBe('19');
    expect(url.searchParams.get('layer2')).toBe('10');
    expect(url.searchParams.get('lat')).toBe('48.85837');
  });
});
