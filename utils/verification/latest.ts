// Jeton de requête : seule la réponse de la dernière requête lancée est
// appliquée, une réponse plus lente d'une requête dépassée est ignorée.
export function createLatest() {
  let last = 0;
  return {
    next: () => ++last,
    isCurrent: (token: number) => token === last,
  };
}
