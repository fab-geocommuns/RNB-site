'use client';

import { fr } from '@codegouvfr/react-dsfr';
import { Badge } from '@codegouvfr/react-dsfr/Badge';
import {
  BuildingAddresses,
  NEARBY_ADDRESSES_RADIUS_M,
} from '@/components/verification/useBuildingAddresses';
import { formatHistoryDate } from '@/utils/verification/history';
import { banMapUrl } from '@/utils/verification/links';

const { decisions } = fr.colors.getHex({ isDark: false });
const mention = { color: decisions.text.mention.grey.default };

// Adresses liées au bâtiment (certification BAN, sources, distance au
// bâtiment) et adresses BAN proches qui ne lui sont pas liées.
export default function AddressesPane({
  addresses,
}: {
  addresses: BuildingAddresses;
}) {
  const { linked, nearby, loading, nearbyError } = addresses;

  return (
    <div>
      <h3 className="fr-text--sm fr-text--bold fr-mb-1v">
        Adresses liées ({linked.length})
      </h3>
      {linked.length === 0 && (
        <p className="fr-text--sm">Aucune adresse liée à ce bâtiment.</p>
      )}
      <ul
        style={{ listStyle: 'none', padding: 0, margin: 0 }}
        className="fr-mb-3v"
      >
        {linked.map((a) => (
          <li key={a.id} className="fr-mb-2v">
            <div className="fr-text--sm fr-mb-0">
              <strong>{a.label}</strong>{' '}
              {a.missing ? (
                <Badge small noIcon severity="error">
                  Absente de la BAN
                </Badge>
              ) : a.unavailable ? (
                <Badge small noIcon severity="warning">
                  BAN indisponible
                </Badge>
              ) : a.certified === null ? null : a.certified ? (
                <Badge small noIcon severity="success">
                  Certifiée
                </Badge>
              ) : (
                <Badge small noIcon severity="warning">
                  Non certifiée
                </Badge>
              )}
            </div>
            <p className="fr-text--xs fr-mb-0" style={mention}>
              {a.id}
              {a.distance !== null
                ? ` · à ${Math.round(a.distance)} m du bâtiment`
                : ''}
              {a.sources.length ? ` · source ${a.sources.join(', ')}` : ''}
              {a.updatedAt ? ` · MAJ ${formatHistoryDate(a.updatedAt)}` : ''}
              {a.position && (
                <>
                  {' · '}
                  <a
                    className="fr-link fr-link--sm"
                    href={banMapUrl(a.position, 20)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    voir dans la BAN
                  </a>
                </>
              )}
            </p>
          </li>
        ))}
      </ul>

      <h3 className="fr-text--sm fr-text--bold fr-mb-1v">
        Adresses BAN proches non liées (moins de {NEARBY_ADDRESSES_RADIUS_M} m)
      </h3>
      {loading ? (
        <p className="fr-text--sm">Recherche…</p>
      ) : nearbyError ? (
        <p className="fr-text--sm">
          Recherche impossible : la BAN n&apos;a pas répondu.
        </p>
      ) : nearby.length === 0 ? (
        <p className="fr-text--sm">Aucune.</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {nearby.map((a) => (
            <li key={a.id} className="fr-text--sm fr-mb-1v">
              {a.label}{' '}
              <span style={mention}>· à {Math.round(a.distance)} m</span>
              {a.certified && (
                <>
                  {' '}
                  <Badge small noIcon severity="success">
                    Certifiée
                  </Badge>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
