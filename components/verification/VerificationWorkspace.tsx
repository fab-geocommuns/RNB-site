'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import maplibregl from 'maplibre-gl';
import { fr } from '@codegouvfr/react-dsfr';
import { Accordion } from '@codegouvfr/react-dsfr/Accordion';
import { Alert } from '@codegouvfr/react-dsfr/Alert';
import { Badge } from '@codegouvfr/react-dsfr/Badge';
import { Button } from '@codegouvfr/react-dsfr/Button';
import { Checkbox } from '@codegouvfr/react-dsfr/Checkbox';
import { Input } from '@codegouvfr/react-dsfr/Input';
import { MainNavigation } from '@codegouvfr/react-dsfr/MainNavigation';
import { createModal } from '@codegouvfr/react-dsfr/Modal';
import { RadioButtons } from '@codegouvfr/react-dsfr/RadioButtons';
import {
  SegmentedControl,
  SegmentedControlProps,
} from '@codegouvfr/react-dsfr/SegmentedControl';
import { Select } from '@codegouvfr/react-dsfr/Select';
import { ToggleSwitch } from '@codegouvfr/react-dsfr/ToggleSwitch';
import { Upload } from '@codegouvfr/react-dsfr/Upload';
import { STYLES } from '@/components/map/layers/backgrounds';
import { DEMOLISHED_COLOR } from '@/components/map/layers/buildings';
import VerificationMap, {
  BDTOPO_COLOR,
  FILL_OPACITY,
  MapRegistry,
  ADDRESS_COLORS,
  MapReport,
  REPORT_COLORS,
  RNB_COLOR,
} from '@/components/verification/VerificationMap';
import {
  BuildingDetails,
  BuildingSummary,
  History,
} from '@/components/verification/BuildingInfo';
import BuildingSearch from '@/components/verification/BuildingSearch';
import AddressesPane from '@/components/verification/AddressesPane';
import ValidationPane from '@/components/verification/ValidationPane';
import OrthoPeriodSlider from '@/components/verification/OrthoPeriodSlider';
import {
  addressesOverlay,
  useBuildingAddresses,
} from '@/components/verification/useBuildingAddresses';
import { useCaseGeometries } from '@/components/verification/useCaseGeometries';
import {
  DEFAULT_OLD_PERIOD,
  OrthoPeriod,
  oldOrthoStyle,
} from '@/components/verification/orthoStyles';
import {
  CaseResult,
  MAX_VERDICTS,
  VerificationSession,
  columnIndex,
  createSession,
  exportFileName,
  exportSession,
  loadSession,
  lostResults,
  markExported,
  normalizeRnbId,
  parseVerdictList,
  rnbIdOf,
  saveSession,
  unexportedCount,
  VerificationView,
} from '@/utils/verification/session';
import { isTextEntry } from '@/utils/verification/shortcuts';
import logo from '@/public/images/logo.png';
import {
  TOOL_NAME,
  VIEW_SLUGS,
  VIEW_TITLES,
  viewDocumentTitle,
  viewFromPath,
  viewPath,
} from '@/utils/verification/views';

const VERDICT_SEVERITY = {
  demoli: 'error',
  debout: 'success',
  doute: 'warning',
  ok: 'success',
  'pas ok': 'error',
  incertain: 'warning',
} as const;

const border = fr.colors.decisions.border.default.grey.default;
const mention = fr.colors.decisions.text.mention.grey.default;

// Bloc de la colonne de gauche : fond légèrement grisé, ou cadre bleu pour
// l'action principale (le verdict).
function Block({
  highlighted = false,
  children,
}: {
  highlighted?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      style={{
        padding: fr.spacing('3v'),
        borderRadius: '0.25rem',
        background: highlighted
          ? fr.colors.decisions.background.default.grey.default
          : fr.colors.decisions.background.alt.grey.default,
        border: `1px solid ${
          highlighted
            ? fr.colors.decisions.border.plain.blueFrance.default
            : border
        }`,
      }}
    >
      {children}
    </section>
  );
}

function Progress({ done, total }: { done: number; total: number }) {
  const percent = total ? Math.round((100 * done) / total) : 0;
  return (
    <div className="fr-mt-2v">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-label="Cas vérifiés"
        style={{
          height: '0.375rem',
          borderRadius: '0.25rem',
          background: border,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${percent}%`,
            height: '100%',
            background: fr.colors.decisions.background.flat.blueFrance.default,
          }}
        />
      </div>
      <p className="fr-text--xs fr-mt-1v fr-mb-0" style={{ color: mention }}>
        {done} / {total} cas vérifiés · {percent} %
      </p>
    </div>
  );
}

function VerdictBadge({ verdict }: { verdict: string }) {
  if (!verdict) return null;
  return (
    <Badge
      small
      noIcon
      severity={
        VERDICT_SEVERITY[verdict as keyof typeof VERDICT_SEVERITY] ?? 'info'
      }
    >
      {verdict}
    </Badge>
  );
}

// Les cartes se suivent : tout mouvement de l'une (glisser, molette, inertie,
// recentrage) est recopié sur les autres. On ne filtre pas sur
// `originalEvent` : les animations de molette et d'inertie n'en portent qu'à
// leur première image. Le drapeau `syncing` évite que les cartes se renvoient
// le mouvement en boucle.
function useMapRegistry(): MapRegistry {
  const maps = useRef(new Set<maplibregl.Map>());
  const syncing = useRef(false);
  return useMemo(
    () => ({
      register(map) {
        maps.current.add(map);
        const onMove = () => {
          if (syncing.current) return;
          syncing.current = true;
          const camera = {
            center: map.getCenter(),
            zoom: map.getZoom(),
            bearing: map.getBearing(),
            pitch: map.getPitch(),
          };
          try {
            maps.current.forEach((other) => {
              if (other !== map) other.jumpTo(camera);
            });
          } finally {
            syncing.current = false;
          }
        };
        map.on('move', onMove);
        return () => {
          map.off('move', onMove);
          maps.current.delete(map);
        };
      },
    }),
    [],
  );
}

// filled: false pour un contour seul (parcelles).
function Swatch({ color, filled = true }: { color: string; filled?: boolean }) {
  return (
    <span
      aria-hidden
      style={{
        display: 'inline-block',
        width: '1.25rem',
        height: '0.875rem',
        marginRight: fr.spacing('1v'),
        verticalAlign: 'middle',
        border: `2px solid ${color}`,
        background: filled
          ? `color-mix(in srgb, ${color} ${FILL_OPACITY * 100}%, transparent)`
          : 'transparent',
      }}
    />
  );
}

function Dot({ color }: { color: string }) {
  return <span style={{ color }}>●</span>;
}

// Réglages de la liste (import, verdicts, passage au cas suivant) et aide
// des raccourcis : hors de la colonne de gauche, derrière la barre d'outils.
const settingsModal = createModal({
  id: 'verification-settings',
  isOpenedByDefault: false,
});
const shortcutsModal = createModal({
  id: 'verification-shortcuts',
  isOpenedByDefault: false,
});

// Contenu de la légende, affiché dans un panneau au-dessus des cartes (pas
// une modale : les cartes restent visibles et utilisables à côté).
function LegendContent({
  view,
  withBdTopo,
  validationLayers,
  rnbPlots,
}: {
  view: ViewId;
  withBdTopo: boolean;
  validationLayers: ValidationLayers;
  // Parcelles affichées sur la carte RNB de la vue « bâti ».
  rnbPlots: boolean;
}) {
  return (
    <ul
      className="fr-text--sm fr-mb-0"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: fr.spacing('2v'),
        listStyle: 'none',
        padding: 0,
        margin: 0,
      }}
    >
      <li>
        <Swatch color={RNB_COLOR} />
        Bâtiment RNB du cas (rnb_id)
      </li>
      {withBdTopo && (
        <li>
          <Swatch color={BDTOPO_COLOR} />
          Bâtiment BD Topo candidat (cleabs_bdtopo)
        </li>
      )}
      {view === 'cartes' ? (
        <>
          <li>
            Adresses BAN (plan) :{' '}
            <Dot color={ADDRESS_COLORS['linked-certified']} /> certifiée{' '}
            <Dot color={ADDRESS_COLORS.nearby} /> non certifiée
          </li>
          <li>
            Signalements (plan) : <Dot color={REPORT_COLORS.pending} /> ouvert{' '}
            <Dot color={REPORT_COLORS.fixed} /> corrigé{' '}
            <Dot color={REPORT_COLORS.rejected} /> refusé
          </li>
          <li>
            Carte RNB : bâtiments du référentiel, coche = validé, rouge = démoli
          </li>
          {rnbPlots && (
            <li>
              <Swatch color={PLOTS_COLOR} filled={false} />
              Carte RNB : parcelle cadastrale et son numéro (à partir du zoom
              16)
            </li>
          )}
        </>
      ) : (
        <>
          <li>
            <Dot color={ADDRESS_COLORS['linked-certified']} /> Adresse liée,
            certifiée BAN
          </li>
          <li>
            <Dot color={ADDRESS_COLORS.linked} /> Adresse liée, non certifiée
          </li>
          <li>
            Adresse BAN proche, non liée (petit point) :{' '}
            <Dot color={ADDRESS_COLORS['nearby-certified']} /> certifiée{' '}
            <Dot color={ADDRESS_COLORS.nearby} /> non certifiée ou inconnue
          </li>
          <li>
            <span style={{ color: ADDRESS_COLORS.link }}>- - -</span> Lien entre
            le bâtiment et une adresse liée
          </li>
          <li>
            Signalements : <Dot color={REPORT_COLORS.pending} /> ouvert{' '}
            <Dot color={REPORT_COLORS.fixed} /> corrigé{' '}
            <Dot color={REPORT_COLORS.rejected} /> refusé
          </li>
          {validationLayers.rnbBuildings && (
            <li>
              <Swatch color={RNB_BUILDINGS_COLOR} />
              Bâtiments du RNB (tous), coche verte = validé,{' '}
              <span style={{ color: DEMOLISHED_COLOR }}>rouge pointillé</span> =
              démoli
            </li>
          )}
          {validationLayers.plots && (
            <li>
              <Swatch color={PLOTS_COLOR} filled={false} />
              Parcelle cadastrale et son numéro (à partir du zoom 16)
            </li>
          )}
        </>
      )}
    </ul>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd
      style={{
        display: 'inline-block',
        minWidth: '1.5rem',
        padding: `0 ${fr.spacing('1v')}`,
        textAlign: 'center',
        border: `1px solid ${border}`,
        borderRadius: '0.25rem',
        background: fr.colors.decisions.background.alt.grey.default,
        fontFamily: 'inherit',
      }}
    >
      {children}
    </kbd>
  );
}

function ShortcutsHelp({ verdictCount }: { verdictCount: number }) {
  const rows: [React.ReactNode, string][] = [
    [
      <>
        <Kbd>1</Kbd> à <Kbd>{Math.max(verdictCount, 1)}</Kbd>
      </>,
      "Choisir un verdict (puis cas suivant, si l'option est active dans les réglages)",
    ],
    [
      <>
        <Kbd>←</Kbd> <Kbd>→</Kbd>
      </>,
      'Cas précédent, cas suivant',
    ],
    [<Kbd key="c">c</Kbd>, 'Écrire un commentaire'],
    [
      <Kbd key="esc">Échap</Kbd>,
      'Quitter le commentaire, ou réduire la carte agrandie',
    ],
    [<Kbd key="m">m</Kbd>, 'Masquer ou afficher les contours'],
    [<Kbd key="?">?</Kbd>, 'Afficher cette aide'],
    [
      "Double-clic sur le titre d'une carte",
      'Agrandir la carte, ou la réduire',
    ],
  ];
  return (
    <dl
      className="fr-text--sm fr-mb-0"
      style={{
        display: 'grid',
        gridTemplateColumns: 'max-content 1fr',
        gap: `${fr.spacing('2v')} ${fr.spacing('4v')}`,
        margin: 0,
      }}
    >
      {rows.map(([keys, action], i) => (
        <Fragment key={i}>
          <dt>{keys}</dt>
          <dd style={{ margin: 0 }}>{action}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

function Pane({
  title,
  hideTitle = false,
  actions,
  scroll = false,
  loading = false,
  maximized,
  hidden = false,
  onToggleMaximize,
  children,
}: {
  title: React.ReactNode;
  // Titre lu par les lecteurs d'écran seulement : l'en-tête manque de place.
  hideTitle?: boolean;
  actions?: React.ReactNode;
  // Contenu texte (pas une carte) : défile, avec une marge intérieure.
  scroll?: boolean;
  // Bâtiment du cas en cours de chargement : badge par-dessus le contenu.
  loading?: boolean;
  // Défini pour un volet qu'on peut agrandir à toute la zone des cartes.
  maximized?: boolean;
  // Une autre carte est agrandie : celle-ci reste montée, mais cachée.
  hidden?: boolean;
  onToggleMaximize?: () => void;
  children: React.ReactNode;
}) {
  return (
    <section
      style={{
        display: hidden ? 'none' : 'flex',
        flexDirection: 'column',
        minHeight: 0,
        gridColumn: maximized ? '1 / -1' : undefined,
        gridRow: maximized ? '1 / -1' : undefined,
        border: `1px solid ${fr.colors.decisions.border.default.grey.default}`,
      }}
    >
      <header
        onDoubleClick={(e) => {
          // Pas sur les contrôles de l'en-tête (curseur, cases, liste).
          if (
            onToggleMaximize &&
            !(e.target as Element).closest('input, select, button, label')
          ) {
            onToggleMaximize();
          }
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: fr.spacing('2v'),
          padding: `${fr.spacing('1v')} ${fr.spacing('2v')}`,
          background: fr.colors.decisions.background.alt.grey.default,
        }}
      >
        <h2
          className={
            hideTitle ? 'fr-sr-only' : 'fr-text--sm fr-text--bold fr-mb-0'
          }
          style={actions ? { whiteSpace: 'nowrap' } : undefined}
        >
          {title}
        </h2>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: fr.spacing('2v'),
            minWidth: 0,
            flex: actions ? 1 : undefined,
            justifyContent: 'flex-end',
          }}
        >
          {actions}
          {onToggleMaximize && (
            <Button
              size="small"
              priority="tertiary no outline"
              iconId={
                maximized ? 'ri-fullscreen-exit-line' : 'ri-fullscreen-line'
              }
              style={{ flexShrink: 0 }}
              title={
                maximized
                  ? 'Réduire la carte (Échap)'
                  : 'Agrandir la carte (double-clic sur le titre)'
              }
              onClick={(e) => {
                onToggleMaximize();
                e.currentTarget.blur();
              }}
            />
          )}
        </div>
      </header>
      <div
        style={{
          flex: 1,
          minHeight: 0,
          position: 'relative',
          ...(scroll ? { overflowY: 'auto', padding: fr.spacing('3v') } : {}),
        }}
      >
        {children}
        {loading && (
          <Badge
            small
            severity="info"
            style={{
              position: 'absolute',
              top: fr.spacing('2v'),
              left: fr.spacing('2v'),
              zIndex: 1,
            }}
          >
            Chargement du bâtiment…
          </Badge>
        )}
      </div>
    </section>
  );
}

// Fonds et calques de la carte de la vue « Vérifier une validation ».
const VALIDATION_BACKGROUNDS = [
  'satellite',
  'vectorIgnStandard',
  'vectorOsm',
] as const;
type ValidationBackground = (typeof VALIDATION_BACKGROUNDS)[number];
const VALIDATION_BACKGROUND_LABELS: Record<ValidationBackground, string> = {
  // Court : l'en-tête de la carte porte aussi les calques et l'agrandissement.
  satellite: 'Ortho',
  vectorIgnStandard: 'Plan IGN',
  vectorOsm: 'OSM',
};
type ValidationLayers = {
  background: ValidationBackground;
  rnbBuildings: boolean;
  plots: boolean;
};
const DEFAULT_VALIDATION_LAYERS: ValidationLayers = {
  background: 'satellite',
  rnbBuildings: true,
  plots: false,
};
const VALIDATION_LAYERS_KEY = 'rnb-verification-batiments:calques-validation';
// Couleurs des calques du site (components/map/layers), pour la légende.
const RNB_BUILDINGS_COLOR = '#1452e3';
const PLOTS_COLOR = '#ea580c';

function readValidationLayers(): ValidationLayers {
  try {
    const saved = JSON.parse(
      localStorage.getItem(VALIDATION_LAYERS_KEY) ?? 'null',
    );
    if (!saved || typeof saved !== 'object') return DEFAULT_VALIDATION_LAYERS;
    return {
      background: VALIDATION_BACKGROUNDS.includes(saved.background)
        ? saved.background
        : DEFAULT_VALIDATION_LAYERS.background,
      rnbBuildings:
        typeof saved.rnbBuildings === 'boolean'
          ? saved.rnbBuildings
          : DEFAULT_VALIDATION_LAYERS.rnbBuildings,
      plots:
        typeof saved.plots === 'boolean'
          ? saved.plots
          : DEFAULT_VALIDATION_LAYERS.plots,
    };
  } catch {
    return DEFAULT_VALIDATION_LAYERS;
  }
}

// Dans l'en-tête de la carte : choix du fond et des calques. Comme le
// curseur des orthos, les contrôles rendent le focus après un clic pour que
// les raccourcis clavier (←/→, m, 1-9) restent actifs.
function ValidationLayersControls({
  value,
  onChange,
}: {
  value: ValidationLayers;
  onChange: (next: ValidationLayers) => void;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: fr.spacing('3v'),
        minWidth: 0,
      }}
    >
      <Checkbox
        small
        orientation="horizontal"
        className="fr-mb-0"
        style={{ flexShrink: 0 }}
        classes={{ content: 'fr-mb-0', inputGroup: 'fr-mb-0' }}
        options={[
          {
            label: 'Bâtiments',
            nativeInputProps: {
              checked: value.rnbBuildings,
              onChange: (e) => {
                onChange({ ...value, rnbBuildings: e.target.checked });
                e.currentTarget.blur();
              },
            },
          },
          {
            label: 'Parcelles',
            nativeInputProps: {
              checked: value.plots,
              onChange: (e) => {
                onChange({ ...value, plots: e.target.checked });
                e.currentTarget.blur();
              },
            },
          },
        ]}
      />
      <Select
        label={null}
        className="fr-mb-0"
        style={{ minWidth: '6.5rem' }}
        nativeSelectProps={{
          value: value.background,
          onChange: (e) => {
            onChange({
              ...value,
              background: e.target.value as ValidationBackground,
            });
            e.currentTarget.blur();
          },
          'aria-label': 'Fond de carte',
          className: 'fr-select--sm',
        }}
      >
        {VALIDATION_BACKGROUNDS.map((id) => (
          <option key={id} value={id}>
            {VALIDATION_BACKGROUND_LABELS[id]}
          </option>
        ))}
      </Select>
    </div>
  );
}

const VIEWS = {
  cartes: 'Vérifier le bâti (cartes)',
  validation: 'Vérifier une validation',
} as const satisfies Record<VerificationView, string>;
type ViewId = keyof typeof VIEWS;
// Dernière vue utilisée : reprise quand l'URL n'en donne pas (/verification).
const VIEW_KEY = 'rnb-verification-batiments:vue';

function readView(): ViewId {
  try {
    const saved = localStorage.getItem(VIEW_KEY);
    return saved && saved in VIEWS ? (saved as ViewId) : 'cartes';
  } catch {
    return 'cartes';
  }
}

// Parcelles sur la carte RNB de la vue « bâti » (affichées par défaut).
const RNB_PLOTS_KEY = 'rnb-verification-batiments:parcelles-carte-rnb';

function readRnbPlots(): boolean {
  try {
    return localStorage.getItem(RNB_PLOTS_KEY) !== 'false';
  } catch {
    return true;
  }
}

const AUTO_ADVANCE_KEY = 'rnb-verification-batiments:cas-suivant-auto';

function readAutoAdvance(): boolean {
  try {
    return localStorage.getItem(AUTO_ADVANCE_KEY) === 'true';
  } catch {
    return false;
  }
}

function VerdictEditor({
  view,
  verdicts,
  onChange,
}: {
  view: string;
  verdicts: string[];
  onChange: (verdicts: string[]) => void;
}) {
  const [text, setText] = useState(verdicts.join(', '));
  useEffect(() => setText(verdicts.join(', ')), [verdicts]);
  const parsed = parseVerdictList(text);
  return (
    <>
      <Input
        label={`Verdicts proposés dans la vue « ${view} »`}
        hintText={`Au plus ${MAX_VERDICTS}, touches 1 à ${MAX_VERDICTS}. Elles sont écrites telles quelles dans la colonne verdict.`}
        nativeInputProps={{
          value: text,
          onChange: (e) => setText(e.target.value),
        }}
      />
      <Button
        size="small"
        disabled={
          parsed.length === 0 || parsed.join(',') === verdicts.join(',')
        }
        onClick={() => onChange(parsed)}
      >
        Appliquer
      </Button>
    </>
  );
}

function readQueryRnbId(): string | null {
  const q = new URLSearchParams(window.location.search).get('q');
  return q ? normalizeRnbId(q) : null;
}

// Garde ?q=<rnb_id> dans l'URL : la barre d'adresse est toujours le lien de
// partage du bâtiment affiché.
function writeQueryRnbId(rnbId: string | null) {
  const url = new URL(window.location.href);
  if (rnbId) url.searchParams.set('q', rnbId);
  else url.searchParams.delete('q');
  if (url.href !== window.location.href) {
    window.history.replaceState(window.history.state, '', url);
  }
}

export default function VerificationWorkspace() {
  const [session, setSession] = useState<VerificationSession | null>(null);
  // Bâtiment cherché hors de la liste (recherche ou lien partagé).
  const [offListRnbId, setOffListRnbId] = useState<string | null>(null);
  // La page ne se rend qu'après lecture du localStorage, côté navigateur.
  const [ready, setReady] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [oldPeriod, setOldPeriod] = useState<OrthoPeriod>(DEFAULT_OLD_PERIOD);
  // La vue est dans l'URL (/verification/bati, /verification/validation) ;
  // sur /verification, celle de la dernière visite.
  const pathname = usePathname();
  const [savedView, setSavedView] = useState<ViewId>('cartes');
  const view: ViewId = viewFromPath(pathname) ?? savedView;
  const [overlaysVisible, setOverlaysVisible] = useState(true);
  const [validationLayers, setValidationLayers] = useState<ValidationLayers>(
    DEFAULT_VALIDATION_LAYERS,
  );
  // Signalements lus sur la carte qui les affiche ; null tant qu'elle ne les
  // a pas lus pour le cas affiché.
  const [mapReports, setMapReports] = useState<MapReport[] | null>(null);
  // Après un verdict, passer seul au cas suivant (préférence du navigateur).
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [rnbPlots, setRnbPlots] = useState(true);
  const [legendOpen, setLegendOpen] = useState(false);
  // Volet agrandi à toute la zone des cartes, ou null.
  const [maximized, setMaximized] = useState<string | null>(null);
  const registry = useMapRegistry();
  const commentRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const saved = loadSession();
    const q = readQueryRnbId();
    setSession(saved);
    if (q && (!saved || rnbIdOf(saved, saved.current) !== q)) {
      setOffListRnbId(q);
    }
    setSavedView(readView());
    setValidationLayers(readValidationLayers());
    setAutoAdvance(readAutoAdvance());
    setRnbPlots(readRnbPlots());
    setReady(true);
  }, []);

  useEffect(() => {
    if (session) setStorageError(!saveSession(session));
  }, [session]);

  const current = session?.current ?? 0;
  const caseRnbId = session ? rnbIdOf(session, current) : '';
  const isOffList = offListRnbId !== null && offListRnbId !== caseRnbId;
  const rnbId = isOffList ? offListRnbId : caseRnbId;
  const cleabsIdx = session ? columnIndex(session.table, 'cleabs_bdtopo') : -1;
  const cleabs =
    session && !isOffList && cleabsIdx !== -1
      ? session.table.rows[current]?.[cleabsIdx]?.trim() || null
      : null;
  const caseData = useCaseGeometries(rnbId, cleabs);
  const addresses = useBuildingAddresses(
    view === 'validation' ? caseData.building : null,
    caseData.center,
  );
  const addressFeatures = useMemo(
    () => addressesOverlay(caseData.center, addresses),
    [caseData.center, addresses],
  );

  // Changer de vue change l'URL sans recharger la page : Next.js suit
  // pushState (usePathname), le bouton Précédent revient à l'autre vue.
  const changeView = (next: ViewId) => {
    if (next === view) return;
    window.history.pushState(null, '', viewPath(next) + window.location.search);
  };

  const changeRnbPlots = (next: boolean) => {
    setRnbPlots(next);
    try {
      localStorage.setItem(RNB_PLOTS_KEY, String(next));
    } catch {
      // Préférence non gardée : sans conséquence.
    }
  };
  const changeAutoAdvance = (next: boolean) => {
    setAutoAdvance(next);
    try {
      localStorage.setItem(AUTO_ADVANCE_KEY, String(next));
    } catch {
      // Préférence non gardée : sans conséquence.
    }
  };
  const changeValidationLayers = (next: ValidationLayers) => {
    setValidationLayers(next);
    try {
      localStorage.setItem(VALIDATION_LAYERS_KEY, JSON.stringify(next));
    } catch {
      // Préférence non gardée : sans conséquence.
    }
  };
  const result = session?.results[current];
  // Chaque vue a sa liste de verdicts.
  const savedVerdicts = session?.verdicts[view];
  const verdicts = useMemo(() => savedVerdicts ?? [], [savedVerdicts]);
  const doneCount = session?.results.filter((r) => r.verdict).length ?? 0;
  const total = session?.table.rows.length ?? 0;
  const unexported = session ? unexportedCount(session) : 0;
  const isLast = session ? current === total - 1 : false;

  useEffect(() => {
    if (ready) writeQueryRnbId(rnbId || null);
  }, [ready, rnbId]);

  // Sur /verification (sans vue), passe à l'URL de la vue reprise.
  useEffect(() => {
    if (ready && !viewFromPath(pathname)) {
      window.history.replaceState(
        window.history.state,
        '',
        viewPath(view) + window.location.search,
      );
    }
  }, [ready, pathname, view]);

  useEffect(() => {
    document.title = viewDocumentTitle(view);
    setMaximized(null);
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      // Préférence non gardée : sans conséquence.
    }
  }, [view]);

  // Changer de cas ou de vue invalide la liste : la carte la relira.
  useEffect(() => setMapReports(null), [rnbId, view]);

  const onReportsInView = useCallback((reports: MapReport[]) => {
    setMapReports((previous) =>
      previous &&
      previous.map((r) => r.id).join() === reports.map((r) => r.id).join()
        ? previous
        : reports,
    );
  }, []);

  const goTo = useCallback((index: number) => {
    setOffListRnbId(null);
    setSession((s) =>
      s && index >= 0 && index < s.table.rows.length
        ? { ...s, current: index }
        : s,
    );
  }, []);

  const updateResult = useCallback((patch: Partial<CaseResult>) => {
    setSession((s) => {
      if (!s) return s;
      const results = [...s.results];
      results[s.current] = { ...results[s.current], ...patch };
      return { ...s, results };
    });
  }, []);

  // Verdict du cas affiché, puis cas suivant si l'option est active (au
  // dernier cas, goTo ne bouge pas : l'encadré de fin de liste s'affiche).
  const setVerdict = useCallback(
    (verdict: string) => {
      updateResult({ verdict });
      if (autoAdvance) goTo(current + 1);
    },
    [autoAdvance, current, goTo, updateResult],
  );

  // Raccourcis : 1 à 9 pour le verdict, flèches gauche/droite pour naviguer.
  // Inactifs dans une modale ouverte (réglages, aide).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        isTextEntry(e.target) ||
        (e.target as Element | null)?.closest?.('.fr-modal') ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }
      const verdict = verdicts[Number(e.key) - 1];
      if (verdict && session && !isOffList) {
        setVerdict(verdict);
      } else if (e.key === '?') {
        shortcutsModal.open();
      } else if (e.key === 'Escape' && maximized) {
        setMaximized(null);
      } else if (e.key === 'ArrowRight' && session) {
        goTo(isOffList ? current : current + 1);
      } else if (e.key === 'ArrowLeft' && session) {
        goTo(isOffList ? current : current - 1);
      } else if (e.key === 'm') {
        setOverlaysVisible((v) => !v);
      } else if (e.key === 'c' && session && !isOffList) {
        e.preventDefault();
        commentRef.current?.focus();
      } else {
        return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, goTo, setVerdict, verdicts, session, isOffList, maximized]);

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const saved = loadSession(file.name);
      const next = createSession(file.name, text, saved);
      const lost = saved ? lostResults(saved, next) : 0;
      if (
        lost > 0 &&
        !window.confirm(
          `Une liste « ${file.name} » déjà en cours a ${lost} verdict(s) qu'aucune ligne de ce fichier ne reprend. Ils seront perdus (exportez-la d'abord pour les garder). Continuer ?`,
        )
      ) {
        return;
      }
      setSession(next);
      setOffListRnbId(null);
      setImportError(null);
      settingsModal.close();
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : 'Fichier illisible.',
      );
    }
  };

  const onExport = () => {
    if (!session) return;
    const blob = new Blob([exportSession(session)], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = exportFileName(session.fileName);
    link.click();
    URL.revokeObjectURL(url);
    setSession((s) => (s ? markExported(s) : s));
  };

  const oldStyle = useMemo(() => oldOrthoStyle(oldPeriod), [oldPeriod]);
  const geometries = caseData.geometries;
  const bounds = caseData.bounds;

  // Volets de carte : agrandir l'un cache les autres, qui restent montés
  // (MapLibre se redimensionne seul à leur retour).
  const paneProps = (id: string) => ({
    maximized: maximized === id,
    hidden: maximized !== null && maximized !== id,
    onToggleMaximize: () =>
      setMaximized((current) => (current === id ? null : id)),
  });

  if (!ready) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: fr.spacing('4v'),
          padding: `0 ${fr.spacing('4v')}`,
          borderBottom: `1px solid ${border}`,
          background: fr.colors.decisions.background.default.grey.default,
        }}
      >
        <Link
          href="/"
          title="Accueil du RNB"
          style={{ display: 'flex', backgroundImage: 'none', flexShrink: 0 }}
        >
          <Image src={logo} alt="RNB" height={32} />
        </Link>
        <h1
          className="fr-text--lg fr-text--bold fr-mb-0"
          style={{ whiteSpace: 'nowrap' }}
        >
          {TOOL_NAME}
        </h1>
        <MainNavigation
          id="verification-views"
          style={{ flex: 1, minWidth: 0 }}
          items={(Object.keys(VIEW_SLUGS) as ViewId[]).map((id) => ({
            text: VIEW_TITLES[id],
            isActive: view === id,
            linkProps: {
              href: viewPath(id) + (rnbId ? `?q=${rnbId}` : ''),
              onClick: (e: React.MouseEvent<HTMLAnchorElement>) => {
                // Ctrl, Cmd, Maj, clic milieu : nouvel onglet, comme un lien.
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) {
                  return;
                }
                // Changement de vue dans la page, sans recharger les cartes.
                e.preventDefault();
                changeView(id);
                // Rend les flèches à la navigation entre cas.
                e.currentTarget.blur();
              },
            },
          }))}
        />
        <div
          style={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            gap: fr.spacing('2v'),
          }}
        >
          {rnbId && (
            <>
              <Button
                size="small"
                priority="tertiary"
                iconId={
                  overlaysVisible ? 'fr-icon-eye-off-line' : 'fr-icon-eye-line'
                }
                title="Masquer ou afficher les contours (touche m)"
                onClick={(e) => {
                  setOverlaysVisible((v) => !v);
                  e.currentTarget.blur();
                }}
              >
                {overlaysVisible
                  ? 'Masquer les contours'
                  : 'Afficher les contours'}
              </Button>
              <Button
                size="small"
                priority={legendOpen ? 'secondary' : 'tertiary'}
                iconId="fr-icon-information-line"
                nativeButtonProps={{
                  'aria-expanded': legendOpen,
                  'aria-controls': 'verification-legend',
                }}
                onClick={(e) => {
                  setLegendOpen((open) => !open);
                  e.currentTarget.blur();
                }}
              >
                Légende
              </Button>
            </>
          )}
          {session && (
            <Button
              size="small"
              priority="tertiary"
              iconId="fr-icon-settings-5-line"
              nativeButtonProps={settingsModal.buttonProps}
            >
              Réglages
            </Button>
          )}
          <Button
            size="small"
            priority="tertiary"
            iconId="fr-icon-question-line"
            title="Raccourcis clavier (touche ?)"
            nativeButtonProps={shortcutsModal.buttonProps}
          />
        </div>
        <Link
          href="/mon-compte"
          className="fr-link fr-link--sm fr-icon-account-circle-line fr-link--icon-left"
          style={{ flexShrink: 0 }}
        >
          Mon compte
        </Link>
      </header>
      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <aside
          style={{
            width: '25rem',
            flexShrink: 0,
            overflowY: 'auto',
            padding: fr.spacing('4v'),
            display: 'flex',
            flexDirection: 'column',
            gap: fr.spacing('4v'),
            borderRight: `1px solid ${border}`,
            background: fr.colors.decisions.background.default.grey.default,
          }}
        >
          <BuildingSearch onSelect={setOffListRnbId} />

          {session ? (
            <Block>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: fr.spacing('2v'),
                }}
              >
                <p
                  className="fr-text--sm fr-text--bold fr-mb-0"
                  title={session.fileName}
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {session.fileName}
                </p>
                <Button
                  size="small"
                  priority="secondary"
                  iconId="fr-icon-download-line"
                  onClick={onExport}
                >
                  Exporter
                </Button>
              </div>
              <Progress done={doneCount} total={total} />
              <p
                className="fr-text--xs fr-mb-0"
                style={{
                  color: unexported
                    ? fr.colors.decisions.text.default.warning.default
                    : mention,
                }}
              >
                {unexported
                  ? `${unexported} cas modifié${unexported > 1 ? 's' : ''} depuis le dernier export`
                  : 'Tout est exporté'}
              </p>
              <div
                className="fr-mt-2v"
                style={{
                  display: 'flex',
                  gap: fr.spacing('2v'),
                  alignItems: 'center',
                }}
              >
                <Button
                  size="small"
                  priority="secondary"
                  iconId="fr-icon-arrow-left-line"
                  title="Cas précédent (←)"
                  disabled={current === 0 && !isOffList}
                  onClick={() => goTo(isOffList ? current : current - 1)}
                />
                <Select
                  label={null}
                  className="fr-mb-0"
                  style={{ flex: 1 }}
                  nativeSelectProps={{
                    value: current,
                    onChange: (e) => goTo(Number(e.target.value)),
                    'aria-label': 'Cas',
                  }}
                >
                  {session.table.rows.map((_, i) => (
                    <option key={i} value={i}>
                      {i + 1}. {rnbIdOf(session, i)}
                      {session.results[i].verdict
                        ? ` · ${session.results[i].verdict}`
                        : ''}
                    </option>
                  ))}
                </Select>
                <Button
                  size="small"
                  priority="secondary"
                  iconId="fr-icon-arrow-right-line"
                  title="Cas suivant (→)"
                  disabled={
                    current === session.table.rows.length - 1 && !isOffList
                  }
                  onClick={() => goTo(isOffList ? current : current + 1)}
                />
              </div>
            </Block>
          ) : (
            <Block>
              <Upload
                label="Importer une liste de cas (CSV)"
                hint="Une ligne par cas, avec au moins une colonne rnb_id."
                nativeInputProps={{
                  accept: '.csv,text/csv',
                  onChange: (e) => {
                    onImport(e.target.files?.[0]);
                    // Permet de rechoisir le même fichier (après « Annuler »).
                    e.target.value = '';
                  },
                }}
              />
            </Block>
          )}

          {importError && (
            <Alert severity="error" small description={importError} />
          )}
          {storageError && (
            <Alert
              severity="warning"
              small
              description="Sauvegarde dans le navigateur impossible : exportez avant de fermer la page."
            />
          )}
          {isOffList && (
            <Alert
              severity="info"
              small
              description={
                session ? (
                  <>
                    Bâtiment hors liste, consultation seule.{' '}
                    <button
                      type="button"
                      className="fr-link fr-link--sm"
                      onClick={() => goTo(current)}
                    >
                      Revenir au cas {current + 1}
                    </button>
                  </>
                ) : (
                  'Consultation seule : importez une liste pour saisir des verdicts.'
                )
              }
            />
          )}

          {caseData.loading && (
            <p className="fr-text--sm fr-mb-0">Chargement du bâtiment…</p>
          )}
          {caseData.error && (
            <Alert severity="error" small description={caseData.error} />
          )}
          {caseData.building && (
            <BuildingSummary
              building={caseData.building}
              center={caseData.center}
              verdictBadge={
                !isOffList && result ? (
                  <VerdictBadge verdict={result.verdict} />
                ) : null
              }
            />
          )}

          {session && result && !isOffList && (
            <Block highlighted>
              {verdicts.length <= 5 ? (
                <SegmentedControl
                  legend="Verdict"
                  small
                  segments={
                    verdicts.map((v, i) => ({
                      label: `${v} (${i + 1})`,
                      nativeInputProps: {
                        checked: result.verdict === v,
                        onChange: () => setVerdict(v),
                      },
                    })) as unknown as SegmentedControlProps['segments']
                  }
                />
              ) : (
                <RadioButtons
                  legend="Verdict"
                  orientation="horizontal"
                  small
                  options={verdicts.map((v, i) => ({
                    label: `${v} (${i + 1})`,
                    nativeInputProps: {
                      checked: result.verdict === v,
                      onChange: () => setVerdict(v),
                    },
                  }))}
                />
              )}
              <Input
                className="fr-mt-3v fr-mb-2v"
                label="Commentaire"
                textArea
                nativeTextAreaProps={{
                  ref: commentRef,
                  rows: 2,
                  value: result.commentaire,
                  onChange: (e) =>
                    updateResult({ commentaire: e.target.value }),
                  onKeyDown: (e) => {
                    if (e.key === 'Escape') e.currentTarget.blur();
                  },
                }}
              />
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: fr.spacing('2v'),
                }}
              >
                <Button
                  size="small"
                  priority="tertiary no outline"
                  disabled={!result.verdict && !result.commentaire}
                  onClick={() => updateResult({ verdict: '', commentaire: '' })}
                >
                  Effacer
                </Button>
                <Button
                  size="small"
                  iconId="fr-icon-arrow-right-line"
                  iconPosition="right"
                  disabled={isLast}
                  onClick={() => goTo(current + 1)}
                >
                  Cas suivant
                </Button>
              </div>
              {isLast && result.verdict && (
                <Alert
                  className="fr-mt-3v"
                  severity={doneCount === total ? 'success' : 'info'}
                  small
                  description={
                    <>
                      Fin de la liste ·{' '}
                      {doneCount === total
                        ? 'tous les cas ont un verdict.'
                        : `${total - doneCount} cas sans verdict.`}{' '}
                      <button
                        type="button"
                        className="fr-link fr-link--sm"
                        onClick={onExport}
                      >
                        Exporter
                      </button>
                    </>
                  }
                />
              )}
              <p
                className="fr-text--xs fr-mt-2v fr-mb-0"
                style={{ color: mention }}
              >
                {autoAdvance ? 'Un verdict passe au cas suivant · ' : ''}
                <button
                  type="button"
                  className="fr-link fr-link--sm"
                  onClick={() => settingsModal.open()}
                >
                  Modifier les verdicts
                </button>
                {' · Raccourcis : touche '}
                <button
                  type="button"
                  className="fr-link fr-link--sm"
                  onClick={() => shortcutsModal.open()}
                >
                  ?
                </button>
              </p>
            </Block>
          )}

          {(caseData.building || session) && (
            <div className="fr-accordions-group">
              {session && result && !isOffList && (
                <Accordion label="Données de la ligne">
                  <dl
                    className="fr-text--sm fr-mb-0"
                    style={{
                      display: 'grid',
                      // Clé plafonnée à la moitié de la largeur : une clé longue passe à la
                      // ligne au lieu d'écraser la colonne des valeurs.
                      gridTemplateColumns: 'fit-content(50%) minmax(0, 1fr)',
                      gap: `${fr.spacing('1v')} ${fr.spacing('3v')}`,
                      margin: 0,
                    }}
                  >
                    {session.table.header.map((name, i) => (
                      <Fragment key={name + i}>
                        <dt
                          style={{ color: mention, overflowWrap: 'anywhere' }}
                        >
                          {name.split('_').map((part, j) => (
                            <Fragment key={j}>
                              {j > 0 && (
                                <>
                                  _<wbr />
                                </>
                              )}
                              {part}
                            </Fragment>
                          ))}
                        </dt>
                        <dd style={{ margin: 0, overflowWrap: 'anywhere' }}>
                          {session.table.rows[current][i] || '—'}
                        </dd>
                      </Fragment>
                    ))}
                  </dl>
                </Accordion>
              )}
              {caseData.building && (
                <BuildingDetails
                  rnbId={caseData.building.rnb_id}
                  center={caseData.center}
                  reports={mapReports}
                />
              )}
            </div>
          )}
        </aside>

        {rnbId ? (
          <div
            style={{
              flex: 1,
              position: 'relative',
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
              gridTemplateRows: '1fr 1fr',
              gap: fr.spacing('1v'),
              padding: fr.spacing('1v'),
              minWidth: 0,
            }}
          >
            {legendOpen && (
              <section
                id="verification-legend"
                aria-label="Légende des cartes"
                style={{
                  position: 'absolute',
                  top: fr.spacing('2v'),
                  right: fr.spacing('2v'),
                  zIndex: 2,
                  width: '24rem',
                  maxHeight: `calc(100% - ${fr.spacing('4v')})`,
                  overflowY: 'auto',
                  padding: fr.spacing('3v'),
                  background:
                    fr.colors.decisions.background.default.grey.default,
                  border: `1px solid ${border}`,
                  boxShadow: '0 2px 6px rgba(0, 0, 18, 0.16)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: fr.spacing('2v'),
                  }}
                >
                  <h2 className="fr-text--sm fr-text--bold fr-mb-0">
                    Légende des cartes
                  </h2>
                  <Button
                    size="small"
                    priority="tertiary no outline"
                    iconId="fr-icon-close-line"
                    title="Fermer la légende"
                    onClick={() => setLegendOpen(false)}
                  />
                </div>
                <LegendContent
                  view={view}
                  withBdTopo={!isOffList && cleabsIdx !== -1}
                  validationLayers={validationLayers}
                  rnbPlots={rnbPlots}
                />
              </section>
            )}
            {view === 'cartes' ? (
              <>
                <Pane
                  title="Plan IGN, adresses BAN et signalements"
                  loading={caseData.loading}
                  {...paneProps('plan')}
                >
                  <VerificationMap
                    key="plan"
                    mapStyle={STYLES.vectorIgnStandard.style}
                    withBan
                    onReportsInView={onReportsInView}
                    geometries={geometries}
                    bounds={bounds}
                    registry={registry}
                    overlaysVisible={overlaysVisible}
                  />
                </Pane>
                <Pane
                  title="Ortho actuelle"
                  loading={caseData.loading}
                  {...paneProps('ortho')}
                >
                  <VerificationMap
                    key="ortho"
                    mapStyle={STYLES.satellite.style}
                    geometries={geometries}
                    bounds={bounds}
                    registry={registry}
                    overlaysVisible={overlaysVisible}
                  />
                </Pane>
                <Pane
                  title="Ortho ancienne"
                  actions={
                    <OrthoPeriodSlider
                      value={oldPeriod}
                      onChange={setOldPeriod}
                    />
                  }
                  loading={caseData.loading}
                  {...paneProps('ortho-ancienne')}
                >
                  <VerificationMap
                    key="ortho-ancienne"
                    mapStyle={oldStyle}
                    geometries={geometries}
                    bounds={bounds}
                    registry={registry}
                    overlaysVisible={overlaysVisible}
                  />
                </Pane>
                <Pane
                  title="Carte RNB (bâtiments du référentiel)"
                  actions={
                    <Checkbox
                      small
                      className="fr-mb-0"
                      classes={{ content: 'fr-mb-0', inputGroup: 'fr-mb-0' }}
                      options={[
                        {
                          label: 'Parcelles',
                          nativeInputProps: {
                            checked: rnbPlots,
                            onChange: (e) => {
                              changeRnbPlots(e.target.checked);
                              // Rend les raccourcis clavier à la page.
                              e.currentTarget.blur();
                            },
                          },
                        },
                      ]}
                    />
                  }
                  loading={caseData.loading}
                  {...paneProps('rnb')}
                >
                  <VerificationMap
                    key="rnb"
                    mapStyle={STYLES.vectorIgnStandard.style}
                    withRnbBuildings
                    withPlots={rnbPlots}
                    geometries={geometries}
                    bounds={bounds}
                    registry={registry}
                    overlaysVisible={overlaysVisible}
                  />
                </Pane>
              </>
            ) : (
              <>
                <Pane
                  title="Carte"
                  hideTitle
                  actions={
                    <ValidationLayersControls
                      value={validationLayers}
                      onChange={changeValidationLayers}
                    />
                  }
                  loading={caseData.loading}
                  {...paneProps('carte')}
                >
                  <VerificationMap
                    key="ortho-adresses"
                    mapStyle={STYLES[validationLayers.background].style}
                    background={validationLayers.background}
                    withRnbBuildings={validationLayers.rnbBuildings}
                    withPlots={validationLayers.plots}
                    onReportsInView={onReportsInView}
                    extra={addressFeatures}
                    geometries={geometries}
                    bounds={bounds}
                    registry={registry}
                    overlaysVisible={overlaysVisible}
                  />
                </Pane>
                <Pane title="Validation" scroll hidden={maximized !== null}>
                  {caseData.building && (
                    <ValidationPane building={caseData.building} />
                  )}
                </Pane>
                <Pane title="Historique" scroll hidden={maximized !== null}>
                  <History rnbId={rnbId} />
                </Pane>
                <Pane title="Adresses (BAN)" scroll hidden={maximized !== null}>
                  <AddressesPane addresses={addresses} />
                </Pane>
              </>
            )}
          </div>
        ) : (
          <div style={{ flex: 1, padding: fr.spacing('6v') }}>
            <p>
              Cherchez un bâtiment par identifiant RNB ou par adresse, ou
              importez un CSV de cas à vérifier.
            </p>
          </div>
        )}
      </div>
      <settingsModal.Component title="Réglages de la liste" size="medium">
        {session && (
          <>
            <ToggleSwitch
              label="Passer au cas suivant après un verdict"
              helperText="Au clavier comme à la souris. Gardé dans ce navigateur."
              checked={autoAdvance}
              onChange={changeAutoAdvance}
              showCheckedHint={false}
              className="fr-mb-6v"
            />
            <VerdictEditor
              view={VIEWS[view]}
              verdicts={verdicts}
              onChange={(list) =>
                setSession((s) =>
                  s ? { ...s, verdicts: { ...s.verdicts, [view]: list } } : s,
                )
              }
            />
            <hr className="fr-mt-6v fr-pb-4v" />
            <Upload
              label="Importer une autre liste (CSV)"
              hint="Les verdicts déjà saisis pour un fichier du même nom sont repris."
              nativeInputProps={{
                accept: '.csv,text/csv',
                onChange: (e) => {
                  onImport(e.target.files?.[0]);
                  // Permet de rechoisir le même fichier (après « Annuler »).
                  e.target.value = '';
                },
              }}
            />
          </>
        )}
      </settingsModal.Component>
      <shortcutsModal.Component title="Raccourcis clavier" size="medium">
        <ShortcutsHelp verdictCount={verdicts.length} />
      </shortcutsModal.Component>
    </div>
  );
}
