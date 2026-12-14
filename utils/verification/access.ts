// L'outil de vérification n'est ouvert qu'à l'équipe RNB : le groupe Django
// « Equipe RNB », renvoyé par `POST /login/` dans `groups`.
export const VERIFICATION_GROUP = 'Equipe RNB';

export function canAccessVerification(groups: string[] | undefined): boolean {
  return groups?.includes(VERIFICATION_GROUP) ?? false;
}
