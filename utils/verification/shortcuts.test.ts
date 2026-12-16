import { describe, expect, it } from 'vitest';
import { isTextEntry } from '@/utils/verification/shortcuts';

// Faux élément : `closest` ne le renvoie que si sa balise est dans le sélecteur.
function el(tagName: string, type = '') {
  const node = {
    tagName,
    type,
    closest: (selector: string) =>
      selector.split(',').some((s) => s.trim() === tagName.toLowerCase())
        ? node
        : null,
  };
  return node as unknown as EventTarget;
}

describe('raccourcis clavier', () => {
  it('ne capte pas la frappe dans un champ texte, une zone de texte ou une liste', () => {
    expect(isTextEntry(el('INPUT', 'text'))).toBe(true);
    expect(isTextEntry(el('TEXTAREA'))).toBe(true);
    expect(isTextEntry(el('SELECT'))).toBe(true);
  });

  it('garde les raccourcis quand le focus est sur un bouton radio de verdict', () => {
    expect(isTextEntry(el('INPUT', 'radio'))).toBe(false);
    expect(isTextEntry(el('INPUT', 'checkbox'))).toBe(false);
  });

  it('garde les raccourcis hors de tout champ', () => {
    const body = { tagName: 'BODY', closest: () => null };
    expect(isTextEntry(body as unknown as EventTarget)).toBe(false);
    expect(isTextEntry(null)).toBe(false);
  });
});
