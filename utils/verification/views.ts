// Chaque vue de la page de vérification a son URL :
// /verification/bati et /verification/validation.
import { VerificationView } from '@/utils/verification/session';

export const VIEW_SLUGS = {
  cartes: 'bati',
  validation: 'validation',
} as const satisfies Record<VerificationView, string>;

// Nom de l'outil : « bâti » + « -scope », l'instrument pour regarder les
// bâtiments de près (clin d'œil au bathyscaphe).
export const TOOL_NAME = 'Bâtiscope';

// Titre d'onglet de chaque vue (métadonnées serveur et changement de vue
// dans la page).
export const VIEW_TITLES = {
  cartes: 'Vérifier le bâti',
  validation: 'Vérifier une validation',
} as const satisfies Record<VerificationView, string>;

export function viewDocumentTitle(view: VerificationView): string {
  return `${VIEW_TITLES[view]} · ${TOOL_NAME} | Référentiel National des Bâtiments`;
}

export type ViewSlug = (typeof VIEW_SLUGS)[VerificationView];

export function viewFromSlug(slug: string): VerificationView | null {
  const entry = Object.entries(VIEW_SLUGS).find(([, s]) => s === slug);
  return entry ? (entry[0] as VerificationView) : null;
}

export function viewPath(view: VerificationView): string {
  return `/verification/${VIEW_SLUGS[view]}`;
}

// « /verification/validation » → 'validation' ; « /verification » → null.
export function viewFromPath(pathname: string | null): VerificationView | null {
  const match = pathname?.match(/^\/verification\/([^/]+)\/?$/);
  return match ? viewFromSlug(match[1]) : null;
}
