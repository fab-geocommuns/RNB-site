import { describe, expect, it } from 'vitest';
import { createLatest } from '@/utils/verification/latest';

describe('dernière requête seulement', () => {
  it('écarte la réponse d’une requête dépassée par une plus récente', () => {
    const latest = createLatest();
    const a = latest.next();
    const b = latest.next();
    expect(latest.isCurrent(a)).toBe(false);
    expect(latest.isCurrent(b)).toBe(true);
  });
});
