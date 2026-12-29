import { describe, expect, it } from 'vitest';
import {
  viewFromPath,
  viewFromSlug,
  viewPath,
} from '@/utils/verification/views';

describe('URL des vues', () => {
  it('donne le chemin de chaque vue', () => {
    expect(viewPath('cartes')).toBe('/verification/bati');
    expect(viewPath('validation')).toBe('/verification/validation');
  });

  it('lit la vue dans le chemin', () => {
    expect(viewFromPath('/verification/bati')).toBe('cartes');
    expect(viewFromPath('/verification/validation/')).toBe('validation');
    expect(viewFromPath('/verification')).toBeNull();
    expect(viewFromPath('/verification/autre')).toBeNull();
    expect(viewFromPath(null)).toBeNull();
  });

  it('refuse un identifiant de vue qui n’est pas une URL', () => {
    expect(viewFromSlug('cartes')).toBeNull();
  });
});
