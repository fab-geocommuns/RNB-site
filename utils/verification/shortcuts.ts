// Vrai si la touche doit aller au champ qui a le focus plutôt qu'aux
// raccourcis de la page. Un bouton radio ou une case ne prend pas de texte :
// les raccourcis y restent actifs (sinon → coche le verdict suivant).
export function isTextEntry(target: EventTarget | null): boolean {
  const element = (target as Element | null)?.closest?.(
    'input, textarea, select, [contenteditable="true"]',
  ) as HTMLInputElement | null | undefined;
  if (!element) return false;
  return !(
    element.tagName === 'INPUT' && ['radio', 'checkbox'].includes(element.type)
  );
}
