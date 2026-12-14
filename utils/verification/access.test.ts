import { describe, expect, it } from 'vitest';
import { canAccessVerification } from '@/utils/verification/access';

describe("accès à l'outil de vérification", () => {
  it("ouvre l'outil à l'équipe RNB", () => {
    expect(canAccessVerification(['Contributors', 'Equipe RNB'])).toBe(true);
  });

  it('le ferme aux autres groupes et aux visiteurs non connectés', () => {
    expect(canAccessVerification(['Contributors', 'Reviewers'])).toBe(false);
    expect(canAccessVerification([])).toBe(false);
    expect(canAccessVerification(undefined)).toBe(false);
  });
});
