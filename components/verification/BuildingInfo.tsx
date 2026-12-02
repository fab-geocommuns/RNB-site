'use client';

import { RefObject, useEffect, useRef, useState } from 'react';
import { fr } from '@codegouvfr/react-dsfr';
import { Accordion } from '@codegouvfr/react-dsfr/Accordion';
import { Badge } from '@codegouvfr/react-dsfr/Badge';
import { Button } from '@codegouvfr/react-dsfr/Button';
import { Tag } from '@codegouvfr/react-dsfr/Tag';
import { BuildingStatusMap } from '@/stores/contribution/contribution-types';
import ReportStatus from '@/components/map/report/ReportStatus';
import { ApiBuilding } from '@/components/verification/useCaseGeometries';
import { useBuildingHistory } from '@/components/verification/useBuildingHistory';
import { MapReport } from '@/components/verification/VerificationMap';
import { Report } from '@/types/report';
import { describeHistory, HistoryTone } from '@/utils/verification/history';
import { banMapUrl, remonterLeTempsUrl } from '@/utils/verification/links';
import {
  loadReport,
  nearbyReports,
  REPORTS_RADIUS_M,
} from '@/utils/verification/reports';

const { decisions } = fr.colors.getHex({ isDark: false });

const TONE_COLORS: Record<HistoryTone, string> = {
  creation: decisions.artwork.major.blueFrance.default,
  validation: decisions.text.default.success.default,
  change: decisions.text.mention.grey.default,
  removal: decisions.text.default.error.default,
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('fr-FR');
}

export function shareUrl(rnbId: string) {
  return `${window.location.origin}/verification?q=${encodeURIComponent(rnbId)}`;
}

function ShareButton({ rnbId }: { rnbId: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [rnbId]);
  return (
    <Button
      size="small"
      priority="tertiary"
      iconId={copied ? 'fr-icon-check-line' : 'fr-icon-links-line'}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(shareUrl(rnbId));
          setCopied(true);
        } catch {
          window.prompt('Lien du bâtiment :', shareUrl(rnbId));
        }
      }}
    >
      {copied ? 'Lien copié' : 'Copier le lien'}
    </Button>
  );
}

// « lat, lon » : se colle tel quel dans Google Maps, le Géoportail ou la
// recherche de la carte RNB.
export function formatLatLon([lon, lat]: [number, number]) {
  return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
}

function CopyCoordinatesButton({ center }: { center: [number, number] }) {
  const [copied, setCopied] = useState(false);
  const text = formatLatLon(center);
  useEffect(() => setCopied(false), [text]);
  return (
    <Button
      size="small"
      priority="tertiary"
      iconId={copied ? 'fr-icon-check-line' : 'fr-icon-map-pin-2-line'}
      title="Copier « lat, lon » dans le presse-papiers"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
        } catch {
          window.prompt('Coordonnées (lat, lon) :', text);
        }
      }}
    >
      {copied ? 'Copié' : text}
    </Button>
  );
}

function ExternalLinks({
  rnbId,
  center,
}: {
  rnbId: string;
  center: [number, number] | null;
}) {
  const links: [string, string][] = [
    ['Carte RNB', `/carte?q=${encodeURIComponent(rnbId)}`],
  ];
  if (center) {
    const [lon, lat] = center;
    links.push(
      ['Carte BAN', banMapUrl(center, 19)],
      ['Remonter le temps', remonterLeTempsUrl(center)],
      [
        'Panoramax',
        `https://api.panoramax.xyz/#focus=map&map=19/${lat}/${lon}`,
      ],
      [
        'Google Maps',
        `https://www.google.com/maps/@?api=1&map_action=map&center=${lat},${lon}&zoom=19&basemap=satellite`,
      ],
    );
  }
  return (
    <ul
      aria-label="Ouvrir dans"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: fr.spacing('1v'),
        listStyle: 'none',
        padding: 0,
        margin: 0,
      }}
    >
      {links.map(([label, href]) => (
        <li key={label}>
          <Tag
            small
            linkProps={{
              href,
              target: '_blank',
              rel: 'noopener noreferrer',
              title: `${label} (nouvel onglet)`,
            }}
          >
            {label}
          </Tag>
        </li>
      ))}
    </ul>
  );
}

export function History({ rnbId }: { rnbId: string }) {
  const { items, error } = useBuildingHistory(rnbId);

  if (error) return <p className="fr-text--sm">Historique indisponible.</p>;
  if (!items) return <p className="fr-text--sm">Chargement…</p>;

  const entries = describeHistory(items);
  const line = decisions.border.default.grey.default;

  return (
    <>
      <div role="list" className="fr-mb-2v">
        {entries.map((entry, i) => (
          <div
            role="listitem"
            key={entry.key}
            style={{
              position: 'relative',
              paddingLeft: fr.spacing('5v'),
              paddingBottom: i < entries.length - 1 ? fr.spacing('3v') : 0,
              borderLeft: `2px solid ${
                i < entries.length - 1 ? line : 'transparent'
              }`,
              marginLeft: fr.spacing('1v'),
            }}
          >
            <span
              aria-hidden
              style={{
                position: 'absolute',
                left: '-7px',
                top: '0.3rem',
                width: '12px',
                height: '12px',
                borderRadius: '50%',
                background: TONE_COLORS[entry.tone],
                border: `2px solid ${decisions.background.default.grey.default}`,
              }}
            />
            <div
              className="fr-text--sm fr-mb-0"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: fr.spacing('2v'),
              }}
            >
              <strong>{entry.title}</strong>
              <span style={{ color: decisions.text.mention.grey.default }}>
                {entry.date}
              </span>
            </div>
            {entry.lines.map((text) => (
              <p
                key={text}
                className="fr-text--xs fr-mb-0"
                style={{ color: decisions.text.mention.grey.default }}
              >
                {text}
              </p>
            ))}
          </div>
        ))}
      </div>
      <a
        className="fr-link fr-link--sm"
        href={`/batiments/${encodeURIComponent(rnbId)}/historique`}
        target="_blank"
        rel="noopener noreferrer"
      >
        Historique complet
      </a>
    </>
  );
}

// Le détail de chaque signalement n'est demandé qu'une fois la section
// ouverte, et gardé pour la session (`loadReport`).
function Reports({ rnbId, reports }: { rnbId: string; reports: MapReport[] }) {
  const [details, setDetails] = useState<Record<number, Report>>({});
  const [failed, setFailed] = useState<Record<number, true>>({});
  const ids = reports.map((r) => r.id).join(',');

  useEffect(() => {
    let active = true;
    reports.forEach((r) =>
      loadReport(r.id)
        .then(
          (report) =>
            active &&
            setDetails((previous) => ({ ...previous, [r.id]: report })),
        )
        .catch(
          () =>
            active && setFailed((previous) => ({ ...previous, [r.id]: true })),
        ),
    );
    return () => {
      active = false;
    };
    // Relancé quand la liste d'identifiants change, pas à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  if (reports.length === 0) {
    return (
      <p className="fr-text--sm fr-mb-0">
        Aucun signalement à moins de {REPORTS_RADIUS_M} m.
      </p>
    );
  }

  const sorted = [...reports].sort(
    (a, b) =>
      Number(details[b.id]?.rnb_id === rnbId) -
      Number(details[a.id]?.rnb_id === rnbId),
  );

  return (
    <ul
      className="fr-text--sm fr-mb-0"
      style={{
        listStyle: 'none',
        padding: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: fr.spacing('2v'),
      }}
    >
      {sorted.map((r) => {
        const report = details[r.id];
        const message = report?.messages[0]?.text;
        return (
          <li key={r.id}>
            <div
              style={{
                display: 'flex',
                gap: fr.spacing('2v'),
                alignItems: 'center',
                flexWrap: 'wrap',
              }}
            >
              <ReportStatus status={r.status as Report['status']} />
              {report?.rnb_id === rnbId && (
                <Badge small noIcon severity="info">
                  Ce bâtiment
                </Badge>
              )}
              <a
                className="fr-link fr-link--sm"
                href={`/carte?report=${r.id}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                n° {r.id}
              </a>
            </div>
            {failed[r.id] && !report ? (
              <p className="fr-text--sm fr-mb-0">Détail indisponible.</p>
            ) : report ? (
              <p className="fr-text--sm fr-mb-0">
                {formatDate(report.created_at)}
                {report.author?.username ? ` · ${report.author.username}` : ''}
                {report.rnb_id && report.rnb_id !== rnbId
                  ? ` · bâtiment ${report.rnb_id}`
                  : ''}
                {report.tags.length ? ` · ${report.tags.join(', ')}` : ''}
                {message ? ` — ${message}` : ''}
              </p>
            ) : (
              <p className="fr-text--sm fr-mb-0">Chargement…</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// Informations sur le bâtiment affiché : statut, adresses, validation,
// signalements proches, historique, liens et lien de partage.
const STATUS_SEVERITY: Record<string, 'error' | 'warning' | undefined> = {
  demolished: 'error',
  notUsable: 'warning',
};

// Identité du bâtiment affiché : statut, validation, adresses, liens et
// boutons de copie.
export function BuildingSummary({
  building,
  center,
  verdictBadge,
}: {
  building: ApiBuilding;
  center: [number, number] | null;
  verdictBadge?: React.ReactNode;
}) {
  const rnbId = building.rnb_id;
  const validators = building.validated_by
    .map((u) => u.organization_short_name || u.username)
    .join(', ');
  const addresses = building.addresses.map((a) =>
    [a.street_number, a.street_rep, a.street, a.city_zipcode, a.city_name]
      .filter(Boolean)
      .join(' '),
  );

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: fr.spacing('2v'),
        }}
      >
        <h2 className="fr-h5 fr-mb-0">{rnbId}</h2>
        {verdictBadge}
      </div>
      <div
        className="fr-mt-1v fr-mb-2v"
        style={{ display: 'flex', flexWrap: 'wrap', gap: fr.spacing('1v') }}
      >
        <Badge small noIcon severity={STATUS_SEVERITY[building.status]}>
          {BuildingStatusMap[
            building.status as keyof typeof BuildingStatusMap
          ] ?? building.status}
        </Badge>
        {!building.is_active && (
          <Badge small noIcon severity="error">
            Inactif
          </Badge>
        )}
        {validators ? (
          <Badge small severity="success">
            Validé par {validators}
          </Badge>
        ) : (
          <Badge small noIcon>
            Non validé
          </Badge>
        )}
      </div>
      <p className="fr-text--sm fr-mb-2v">
        <span
          className="fr-icon-map-pin-2-line fr-icon--sm fr-mr-1v"
          aria-hidden
          style={{ color: decisions.text.mention.grey.default }}
        />
        {addresses.length ? addresses.join(' ; ') : <em>Aucune adresse</em>}
      </p>
      <div
        className="fr-mb-2v"
        style={{ display: 'flex', flexWrap: 'wrap', gap: fr.spacing('2v') }}
      >
        <ShareButton rnbId={rnbId} />
        {center && <CopyCoordinatesButton center={center} />}
      </div>
      <ExternalLinks rnbId={rnbId} center={center} />
    </div>
  );
}

// La section des signalements reste ouverte ou fermée d'un cas à l'autre.
// Section Signalements ouverte ou non, gardée d'un cas à l'autre.
let reportsOpen = false;

// Suit l'ouverture réelle de la section qui contient `ref`. Dans un
// `fr-accordions-group`, le JS du DSFR referme une section quand on en ouvre
// une autre sans passer par React : on lit donc la classe que le DSFR pose.
function useSectionOpen(ref: RefObject<HTMLElement | null>) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const collapse = ref.current?.closest('.fr-collapse');
    if (!collapse) return;
    const read = () => {
      const value = collapse.classList.contains('fr-collapse--expanded');
      reportsOpen = value;
      setOpen(value);
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(collapse, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, [ref]);
  return open;
}

// Sections repliables sur le bâtiment : signalements proches et historique.
// À placer dans un `fr-accordions-group`. `reports` vaut `null` tant que la
// carte plan n'a pas lu les signalements du cas. Le détail des signalements
// n'est demandé que section ouverte.
export function BuildingDetails({
  rnbId,
  center,
  reports,
}: {
  rnbId: string;
  center: [number, number] | null;
  reports: MapReport[] | null;
}) {
  const [defaultOpen] = useState(reportsOpen);
  const reportsRef = useRef<HTMLDivElement>(null);
  const open = useSectionOpen(reportsRef);
  const nearby = center ? nearbyReports(reports, center) : [];
  return (
    <>
      <Accordion
        label={`Signalements proches (${nearby ? nearby.length : '…'})`}
        defaultExpanded={defaultOpen}
      >
        <div ref={reportsRef}>
          {!nearby ? (
            <p className="fr-text--sm fr-mb-0">Lecture de la carte…</p>
          ) : (
            open && <Reports rnbId={rnbId} reports={nearby} />
          )}
        </div>
      </Accordion>
      <Accordion label="Historique">
        <History rnbId={rnbId} />
      </Accordion>
    </>
  );
}
