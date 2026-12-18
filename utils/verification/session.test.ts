import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseCsv, toCsv } from '@/utils/verification/csv';
import {
  createSession,
  exportFileName,
  exportSession,
  loadSession,
  lostResults,
  markExported,
  parseVerdictList,
  rnbIdOf,
  unexportedCount,
} from '@/utils/verification/session';

describe('parseCsv / toCsv', () => {
  it('lit les champs entre guillemets, les retours à la ligne et le BOM', () => {
    const table = parseCsv('﻿a,b\r\n1,"x, ""y""\nz"\r\n\r\n');
    expect(table.header).toEqual(['a', 'b']);
    expect(table.rows).toEqual([['1', 'x, "y"\nz']]);
    expect(toCsv(table)).toBe('a,b\n1,"x, ""y""\nz"\n');
  });

  it('détecte le point-virgule', () => {
    const table = parseCsv('rnb_id;note\nA;1,5\n');
    expect(table.delimiter).toBe(';');
    expect(table.rows).toEqual([['A', '1,5']]);
  });
});

const CSV =
  'tranche,rnb_id,verdict,commentaire,ratio\n>=10,AAA,,,64.1\n>=10,BBB,debout,déjà vu,3\n';

describe('createSession', () => {
  it('refuse un CSV sans rnb_id', () => {
    expect(() => createSession('f.csv', 'id\n1\n', null)).toThrow(/rnb_id/);
  });

  it('reprend les verdicts du fichier', () => {
    const session = createSession('f.csv', CSV, null);
    expect(session.results).toEqual([
      { verdict: '', commentaire: '' },
      { verdict: 'debout', commentaire: 'déjà vu' },
    ]);
  });

  it('garde les verdicts sauvegardés pour le même fichier', () => {
    const saved = createSession('f.csv', CSV, null);
    saved.results[0] = { verdict: 'demoli', commentaire: 'parking' };
    saved.current = 1;
    const session = createSession('f.csv', CSV, saved);
    expect(session.results[0]).toEqual({
      verdict: 'demoli',
      commentaire: 'parking',
    });
    expect(session.results[1].verdict).toBe('debout');
    expect(session.current).toBe(1);
  });

  it('ignore une sauvegarde dont les cas diffèrent', () => {
    const saved = createSession('f.csv', CSV, null);
    saved.results[0] = { verdict: 'demoli', commentaire: '' };
    const other = CSV.replace('AAA', 'CCC');
    expect(createSession('f.csv', other, saved).results[0].verdict).toBe('');
  });
});

describe('exportSession', () => {
  it('garde les colonnes et leur ordre, remplit verdict et commentaire', () => {
    const session = createSession('f.csv', CSV, null);
    session.results[0] = { verdict: 'demoli', commentaire: 'vu, rasé' };
    expect(exportSession(session)).toBe(
      'tranche,rnb_id,verdict,commentaire,ratio\n' +
        '>=10,AAA,demoli,"vu, rasé",64.1\n' +
        '>=10,BBB,debout,déjà vu,3\n',
    );
  });

  it('ajoute les colonnes absentes', () => {
    const session = createSession('f.csv', 'rnb_id\nAAA\n', null);
    session.results[0] = { verdict: 'doute', commentaire: '' };
    expect(exportSession(session)).toBe(
      'rnb_id,verdict,commentaire\nAAA,doute,\n',
    );
  });

  it('nomme le fichier exporté', () => {
    expect(exportFileName('echantillon.csv')).toBe('echantillon-verifie.csv');
  });
});

describe('unexportedCount', () => {
  it('compte les cas modifiés depuis le fichier importé, puis depuis le dernier export', () => {
    const session = createSession('f.csv', CSV, null);
    // Le verdict « debout » vient du fichier : rien à exporter.
    expect(unexportedCount(session)).toBe(0);

    session.results[0] = { verdict: 'demoli', commentaire: '' };
    session.results[1] = { verdict: 'debout', commentaire: 'revu' };
    expect(unexportedCount(session)).toBe(2);

    const exported = markExported(session);
    expect(unexportedCount(exported)).toBe(0);
    exported.results[0] = { verdict: 'doute', commentaire: '' };
    expect(unexportedCount(exported)).toBe(1);
  });

  it('compte tout cas saisi dans une session enregistrée sans référence', () => {
    const { exported: _, ...old } = createSession('f.csv', CSV, null);
    expect(unexportedCount(old)).toBe(1);
  });
});

describe('verdicts', () => {
  it('propose une liste par vue, plus les verdicts déjà présents dans le fichier', () => {
    const session = createSession('f.csv', CSV.replace('debout', 'rase'), null);
    expect(session.verdicts).toEqual({
      cartes: ['demoli', 'debout', 'doute', 'rase'],
      validation: ['ok', 'pas ok', 'incertain', 'rase'],
    });
  });

  it('garde les listes sauvegardées pour le fichier', () => {
    const saved = createSession('f.csv', CSV, null);
    saved.verdicts = { cartes: ['bon', 'mauvais'], validation: ['oui'] };
    expect(createSession('f.csv', CSV, saved).verdicts).toEqual({
      cartes: ['bon', 'mauvais', 'debout'],
      validation: ['oui', 'debout'],
    });
  });

  it('lit une liste saisie, sans vide ni doublon, au plus 9', () => {
    expect(parseVerdictList(' bon, mauvais,, bon ,doute ')).toEqual([
      'bon',
      'mauvais',
      'doute',
    ]);
    expect(parseVerdictList('a,b,c,d,e,f,g,h,i,j')).toHaveLength(9);
  });
});

describe('identifiants RNB du fichier', () => {
  it('normalise la casse, les tirets et les espaces', () => {
    const session = createSession('f.csv', 'rnb_id\nndtb-6fjz-8g13\n', null);
    expect(rnbIdOf(session, 0)).toBe('NDTB6FJZ8G13');
  });
});

describe('réimport d’un fichier du même nom', () => {
  it('reprend les verdicts par rnb_id quand les cas diffèrent', () => {
    const saved = createSession('f.csv', 'rnb_id\nAAA\nBBB\n', null);
    saved.results = [
      { verdict: 'demoli', commentaire: '' },
      { verdict: 'debout', commentaire: 'vu' },
    ];
    const session = createSession('f.csv', 'rnb_id\nBBB\nCCC\n', saved);
    expect(session.results).toEqual([
      { verdict: 'debout', commentaire: 'vu' },
      { verdict: '', commentaire: '' },
    ]);
    expect(lostResults(saved, session)).toBe(1);
  });

  it('ne compte aucune perte pour le même fichier', () => {
    const saved = createSession('f.csv', CSV, null);
    saved.results[0] = { verdict: 'demoli', commentaire: '' };
    expect(lostResults(saved, createSession('f.csv', CSV, saved))).toBe(0);
  });
});

describe('verdicts venus du fichier', () => {
  it('ne propose pas plus de 9 verdicts', () => {
    const rows = Array.from({ length: 8 }, (_, i) => `A${i},v${i}`).join('\n');
    const session = createSession('f.csv', `rnb_id,verdict\n${rows}\n`, null);
    expect(session.verdicts.cartes).toHaveLength(9);
    expect(session.verdicts.validation).toHaveLength(9);
  });
});

describe('sessions sauvegardées avant les verdicts par vue', () => {
  afterEach(() => vi.unstubAllGlobals());

  const load = (verdicts: unknown) => {
    const session = { ...createSession('f.csv', CSV, null), verdicts };
    const store: Record<string, string> = {
      'rnb-verification-batiments:f.csv': JSON.stringify(session),
    };
    vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null });
    return loadSession('f.csv')?.verdicts;
  };

  it('gardent leur liste unique pour la vue cartes', () => {
    expect(load(['bon', 'mauvais'])).toEqual({
      cartes: ['bon', 'mauvais'],
      validation: ['ok', 'pas ok', 'incertain'],
    });
  });

  it('prennent les listes par défaut si elles n’en ont pas', () => {
    expect(load(undefined)).toEqual({
      cartes: ['demoli', 'debout', 'doute'],
      validation: ['ok', 'pas ok', 'incertain'],
    });
  });
});

describe('réimport avec un rnb_id en double', () => {
  it('compte le verdict d’une ligne en double qui disparaît', () => {
    const saved = createSession('f.csv', 'rnb_id\nAAA\nAAA\nBBB\n', null);
    saved.results[0] = { verdict: 'demoli', commentaire: '' };
    saved.results[1] = { verdict: 'debout', commentaire: 'x' };
    const next = createSession('f.csv', 'rnb_id\nAAA\nBBB\n', saved);
    expect(lostResults(saved, next)).toBe(1);
  });

  it('reprend chaque verdict sur son candidat BD Topo', () => {
    const saved = createSession(
      'f.csv',
      'rnb_id,cleabs_bdtopo\nAAA,C1\nAAA,C2\n',
      null,
    );
    saved.results[0] = { verdict: 'demoli', commentaire: 'c1' };
    saved.results[1] = { verdict: 'debout', commentaire: 'c2' };
    const next = createSession(
      'f.csv',
      'rnb_id,cleabs_bdtopo\nAAA,C2\n',
      saved,
    );
    expect(next.results).toEqual([{ verdict: 'debout', commentaire: 'c2' }]);
    expect(lostResults(saved, next)).toBe(1);
  });

  it('reprend les verdicts quand la colonne cleabs est ajoutée ou retirée', () => {
    const withCleabs = 'rnb_id,cleabs_bdtopo\nAAA,c1\nBBB,C2\n';
    const saved = createSession('f.csv', withCleabs, null);
    saved.results[0] = { verdict: 'demoli', commentaire: '' };
    saved.results[1] = { verdict: 'debout', commentaire: '' };
    const without = createSession('f.csv', 'rnb_id\nBBB\nAAA\n', saved);
    expect(without.results.map((r) => r.verdict)).toEqual(['debout', 'demoli']);
    expect(lostResults(saved, without)).toBe(0);
    const back = createSession(
      'f.csv',
      'rnb_id,cleabs_bdtopo\nAAA,C1\n',
      without,
    );
    expect(back.results.map((r) => r.verdict)).toEqual(['demoli']);
  });

  it('reprend un verdict malgré une casse différente du cleabs', () => {
    const saved = createSession(
      'f.csv',
      'rnb_id,cleabs_bdtopo\nAAA,c1\n',
      null,
    );
    saved.results[0] = { verdict: 'demoli', commentaire: '' };
    const next = createSession(
      'f.csv',
      'rnb_id,cleabs_bdtopo\nBBB,C9\nAAA,C1\n',
      saved,
    );
    expect(next.results[1].verdict).toBe('demoli');
  });
});
