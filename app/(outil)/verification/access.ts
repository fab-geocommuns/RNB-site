import { auth } from '@/app/api/auth/[...nextauth]/auth';
import { canAccessVerification } from '@/utils/verification/access';

// Réservé à l'équipe RNB : pour les autres, connectés ou non, la page
// n'existe pas (404), titre compris. Contrôle côté serveur, sur la session
// signée.
export async function hasAccess() {
  const session = await auth();
  return canAccessVerification(session?.groups);
}
