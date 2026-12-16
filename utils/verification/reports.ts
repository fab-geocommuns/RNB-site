import type { MapReport } from '@/components/verification/VerificationMap';
import { distanceMeters } from '@/components/verification/useBuildingAddresses';
import type { Report } from '@/types/report';
import { rnbApi } from '@/utils/rnbApi';

// Rayon autour du bâtiment dans lequel on liste les signalements.
export const REPORTS_RADIUS_M = 60;

// `null` : signalements pas encore lus sur la carte (à ne pas afficher comme
// « aucun signalement »).
export function nearbyReports(
  reports: MapReport[] | null,
  center: [number, number],
): MapReport[] | null {
  if (!reports) return null;
  return reports.filter(
    (r) => distanceMeters(center, [r.lon, r.lat]) <= REPORTS_RADIUS_M,
  );
}

// Détail d'un signalement, gardé pour la session : revenir sur un cas ne
// relance pas les requêtes. Un échec n'est pas gardé.
const cache = new Map<number, Promise<Report>>();

export function loadReport(id: number): Promise<Report> {
  const cached = cache.get(id);
  if (cached) return cached;
  const request = rnbApi.get<Report>(`reports/${id}/`);
  request.catch(() => cache.delete(id));
  cache.set(id, request);
  return request;
}
