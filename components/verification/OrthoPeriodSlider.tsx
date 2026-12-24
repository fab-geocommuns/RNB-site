import { fr } from '@codegouvfr/react-dsfr';
import {
  ORTHO_PERIODS,
  OrthoPeriod,
} from '@/components/verification/orthoStyles';

// Curseur à un cran par millésime, pour faire défiler les orthos anciennes.
// Après un clic ou un glissé, le curseur rend le focus : les flèches ←/→
// reviennent à la navigation entre cas. Au clavier (Tab), les flèches
// déplacent le curseur tant qu'il a le focus.
export default function OrthoPeriodSlider({
  value,
  onChange,
}: {
  value: OrthoPeriod;
  onChange: (period: OrthoPeriod) => void;
}) {
  const index = ORTHO_PERIODS.indexOf(value);
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: fr.spacing('2v'),
        flex: 1,
        minWidth: 0,
        maxWidth: '22rem',
      }}
    >
      <span className="fr-text--xs fr-mb-0">
        {ORTHO_PERIODS[0].slice(0, 4)}
      </span>
      <input
        type="range"
        min={0}
        max={ORTHO_PERIODS.length - 1}
        step={1}
        value={index}
        list="ortho-periods"
        onChange={(e) => onChange(ORTHO_PERIODS[Number(e.target.value)])}
        onPointerUp={(e) => e.currentTarget.blur()}
        aria-label="Période de l'ortho ancienne"
        aria-valuetext={value}
        style={{
          flex: 1,
          minWidth: 0,
          accentColor: fr.colors.decisions.background.active.blueFrance.default,
          cursor: 'pointer',
        }}
      />
      <datalist id="ortho-periods">
        {ORTHO_PERIODS.map((p, i) => (
          <option key={p} value={i} label={p} />
        ))}
      </datalist>
      <span className="fr-text--xs fr-mb-0">
        {ORTHO_PERIODS[ORTHO_PERIODS.length - 1].slice(-4)}
      </span>
      <span
        className="fr-text--sm fr-text--bold fr-mb-0"
        style={{ minWidth: '5.5rem', textAlign: 'right' }}
      >
        {value}
      </span>
    </div>
  );
}
