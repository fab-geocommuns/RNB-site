// Session de vérification : un CSV importé, une ligne par cas, un verdict et un
// commentaire par ligne. La session est gardée dans le localStorage du
// navigateur, une entrée par nom de fichier, pour survivre à un rechargement.

import { CsvTable, parseCsv, toCsv } from '@/utils/verification/csv';

// Les deux vues de la page : vérifier le bâti sur les cartes, ou vérifier
// une validation.
export type VerificationView = 'cartes' | 'validation';
export type VerdictLists = Record<VerificationView, string[]>;

// Verdicts proposés par défaut, une liste par vue ; chaque liste est
// modifiable dans la page et gardée avec la session. Au plus 9, pour les
// raccourcis 1 à 9.
export const DEFAULT_VERDICTS: VerdictLists = {
  cartes: ['demoli', 'debout', 'doute'],
  validation: ['ok', 'pas ok', 'incertain'],
};
export const MAX_VERDICTS = 9;

// « bon, mauvais , doute » → ['bon', 'mauvais', 'doute'] (sans doublon ni vide).
export function parseVerdictList(text: string): string[] {
  const values = text
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  return Array.from(new Set(values)).slice(0, MAX_VERDICTS);
}

export type CaseResult = { verdict: string; commentaire: string };

export type VerificationSession = {
  fileName: string;
  table: CsvTable;
  results: CaseResult[];
  current: number;
  verdicts: VerdictLists;
  // Verdicts et commentaires tels qu'ils sont dans le dernier CSV connu :
  // le fichier importé, puis le dernier export. Absent des sessions
  // enregistrées avant ce champ.
  exported?: CaseResult[];
};

const RNB_ID = 'rnb_id';
const CLEABS = 'cleabs_bdtopo';
const VERDICT = 'verdict';
const COMMENT = 'commentaire';

export function columnIndex(table: CsvTable, name: string): number {
  return table.header.findIndex((h) => h.trim().toLowerCase() === name);
}

// « ndtb-6fjz 8g13 » → « NDTB6FJZ8G13 », la forme que renvoie l'API.
export function normalizeRnbId(value: string): string {
  return value.replace(/[\s-]/g, '').toUpperCase();
}

export function rnbIdOf(session: VerificationSession, row: number): string {
  return normalizeRnbId(
    session.table.rows[row]?.[columnIndex(session.table, RNB_ID)] ?? '',
  );
}

// Clé d'un cas : le rnb_id, et le candidat BD Topo quand les deux fichiers
// comparés ont la colonne cleabs (sinon un fichier qui l'ajoute ou la retire
// perdrait tous ses verdicts).
type CaseKey = (session: VerificationSession, row: number) => string;

function caseKeyFor(a: VerificationSession, b: VerificationSession): CaseKey {
  const withCleabs =
    columnIndex(a.table, CLEABS) !== -1 && columnIndex(b.table, CLEABS) !== -1;
  return (session, row) => {
    const idx = columnIndex(session.table, CLEABS);
    const cleabs = withCleabs ? (session.table.rows[row]?.[idx] ?? '') : '';
    return `${rnbIdOf(session, row)}|${cleabs.trim().toUpperCase()}`;
  };
}

function sameCases(a: VerificationSession, b: VerificationSession): boolean {
  const key = caseKeyFor(a, b);
  return (
    a.table.rows.length === b.table.rows.length &&
    a.table.rows.every((_, i) => key(a, i) === key(b, i))
  );
}

function hasResult(result: CaseResult | undefined): result is CaseResult {
  return Boolean(result && (result.verdict || result.commentaire));
}

// Verdicts saisis dans `saved`, rangés par cas, dans l'ordre du fichier.
function savedByCase(
  saved: VerificationSession,
  caseKey: CaseKey,
): Map<string, CaseResult[]> {
  const byCase = new Map<string, CaseResult[]>();
  saved.results.forEach((result, i) => {
    if (!hasResult(result)) return;
    const key = caseKey(saved, i);
    byCase.set(key, [...(byCase.get(key) ?? []), result]);
  });
  return byCase;
}

// Verdicts saisis dans `saved` qu'aucune ligne de `next` ne reprend : ils
// seraient perdus en remplaçant la sauvegarde par `next`.
export function lostResults(
  saved: VerificationSession,
  next: VerificationSession,
): number {
  const caseKey = caseKeyFor(saved, next);
  const byCase = savedByCase(saved, caseKey);
  next.table.rows.forEach((_, i) => byCase.get(caseKey(next, i))?.shift());
  return Array.from(byCase.values()).reduce((n, list) => n + list.length, 0);
}

// Crée la session depuis le texte du CSV. Si une session sauvegardée porte le
// même nom de fichier et les mêmes cas, les verdicts déjà saisis l'emportent.
export function createSession(
  fileName: string,
  text: string,
  saved: VerificationSession | null,
): VerificationSession {
  const table = parseCsv(text);
  if (columnIndex(table, RNB_ID) === -1) {
    throw new Error('Le fichier doit contenir une colonne « rnb_id ».');
  }
  if (table.rows.length === 0) {
    throw new Error('Le fichier ne contient aucune ligne.');
  }
  const verdictIdx = columnIndex(table, VERDICT);
  const commentIdx = columnIndex(table, COMMENT);
  const fromFile: CaseResult[] = table.rows.map((row) => ({
    verdict: verdictIdx === -1 ? '' : (row[verdictIdx] ?? '').trim(),
    commentaire: commentIdx === -1 ? '' : (row[commentIdx] ?? ''),
  }));

  const session: VerificationSession = {
    fileName,
    table,
    results: fromFile,
    current: 0,
    verdicts: saved?.verdicts ?? DEFAULT_VERDICTS,
    exported: fromFile.map((r) => ({ ...r })),
  };
  if (saved && saved.fileName === fileName && sameCases(saved, session)) {
    session.results = fromFile.map((result, i) => {
      const previous = saved.results[i];
      return hasResult(previous) ? previous : result;
    });
    session.current = saved.current;
  } else if (saved && saved.fileName === fileName) {
    // Même nom, autres cas (lignes ajoutées, retirées ou déplacées) : les
    // verdicts saisis suivent leur cas.
    const caseKey = caseKeyFor(saved, session);
    const byCase = savedByCase(saved, caseKey);
    session.results = fromFile.map(
      (result, i) => byCase.get(caseKey(session, i))?.shift() ?? result,
    );
  }
  // Un verdict déjà présent dans le fichier reste proposé, dans les deux vues.
  const fileVerdicts = session.results.map((r) => r.verdict);
  session.verdicts = {
    cartes: withVerdicts(session.verdicts.cartes, fileVerdicts),
    validation: withVerdicts(session.verdicts.validation, fileVerdicts),
  };
  return session;
}

function withVerdicts(list: string[], added: string[]): string[] {
  const known = new Set(list);
  const extra = added.filter((v) => v && !known.has(v) && known.add(v));
  return [...list, ...extra].slice(0, MAX_VERDICTS);
}

// Sessions sauvegardées avant les verdicts par vue : sans liste (avant les
// verdicts éditables) ou avec une seule liste, celle de la vue « cartes ».
function verdictListsOf(saved: unknown): VerdictLists {
  if (Array.isArray(saved)) {
    return { ...DEFAULT_VERDICTS, cartes: saved };
  }
  const lists = (saved ?? {}) as Partial<VerdictLists>;
  return {
    cartes: lists.cartes ?? DEFAULT_VERDICTS.cartes,
    validation: lists.validation ?? DEFAULT_VERDICTS.validation,
  };
}

// CSV d'origine, colonnes et ordre conservés, verdict et commentaire remplis
// (colonnes ajoutées à la fin si absentes).
export function exportSession(session: VerificationSession): string {
  const header = [...session.table.header];
  let verdictIdx = columnIndex(session.table, VERDICT);
  let commentIdx = columnIndex(session.table, COMMENT);
  if (verdictIdx === -1) verdictIdx = header.push(VERDICT) - 1;
  if (commentIdx === -1) commentIdx = header.push(COMMENT) - 1;

  const rows = session.table.rows.map((row, i) => {
    const out = [...row];
    while (out.length < header.length) out.push('');
    out[verdictIdx] = session.results[i].verdict;
    out[commentIdx] = session.results[i].commentaire;
    return out;
  });
  return toCsv({ delimiter: session.table.delimiter, header, rows });
}

// Session après un export : ce qui vient d'être écrit devient la référence.
export function markExported(
  session: VerificationSession,
): VerificationSession {
  return { ...session, exported: session.results.map((r) => ({ ...r })) };
}

// Nombre de cas dont le verdict ou le commentaire diffère du dernier CSV
// connu (fichier importé ou dernier export) : ce qu'un export ajouterait.
export function unexportedCount(session: VerificationSession): number {
  const base = session.exported ?? [];
  return session.results.filter(
    (r, i) =>
      r.verdict !== (base[i]?.verdict ?? '') ||
      r.commentaire !== (base[i]?.commentaire ?? ''),
  ).length;
}

export function exportFileName(fileName: string): string {
  return fileName.replace(/(\.csv)?$/i, '-verifie.csv');
}

// --- Stockage navigateur ---

const STORAGE_PREFIX = 'rnb-verification-batiments:';
const LAST_KEY = `${STORAGE_PREFIX}dernier-fichier`;

export function loadSession(fileName?: string): VerificationSession | null {
  try {
    const name = fileName ?? localStorage.getItem(LAST_KEY);
    if (!name) return null;
    const raw = localStorage.getItem(STORAGE_PREFIX + name);
    if (!raw) return null;
    const session = JSON.parse(raw) as VerificationSession;
    return { ...session, verdicts: verdictListsOf(session.verdicts) };
  } catch {
    return null;
  }
}

export function saveSession(session: VerificationSession): boolean {
  try {
    localStorage.setItem(
      STORAGE_PREFIX + session.fileName,
      JSON.stringify(session),
    );
    localStorage.setItem(LAST_KEY, session.fileName);
    return true;
  } catch {
    return false;
  }
}
