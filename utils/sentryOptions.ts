// Options Sentry communes au client, au serveur et à l'edge.
//
// Le DSN vient de l'environnement : seuls nos déploiements Vercel (Production
// et Preview) le définissent. Une copie du dépôt lancée ailleurs n'a pas de DSN
// et n'envoie donc rien à notre projet Sentry.
//
// Les variables NEXT_PUBLIC_* sont écrites en toutes lettres pour que Next les
// remplace dans le bundle client.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN || undefined;

// Même nommage que celui que le SDK appliquait seul (`vercel-production`,
// `vercel-preview`), pour ne pas casser l'historique ni les alertes. Le SDK
// edge, lui, ne le faisait pas : ses événements arrivaient sans environment.
const vercelEnv = process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.VERCEL_ENV;
const environment = vercelEnv ? `vercel-${vercelEnv}` : 'hors-vercel';

export const sentryEnabled =
  Boolean(dsn) && process.env.NODE_ENV !== 'development';

export const sentryBaseOptions = {
  dsn,
  environment,
  enabled: sentryEnabled,
};
