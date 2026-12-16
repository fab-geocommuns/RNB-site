import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MergePanel from '../../components/contribution/MergePanel';
import {
  editionActions,
  editionReducer,
} from '../../stores/edition/edition-slice';

// Dépendances simulées pour rendre le panneau avec un état contrôlé.
vi.mock('../../stores/store', () => ({ Actions: {} }));

const { mockState } = vi.hoisted(() => ({
  mockState: {
    edition: {
      merge: {
        candidates: [
          {
            rnbId: 'UNVALIDATED',
            data: { rnb_id: 'UNVALIDATED', validated_by: [] as unknown[] },
          },
          {
            rnbId: 'VALIDATED',
            data: {
              rnb_id: 'VALIDATED',
              validated_by: [{ username: 'validator' }],
            },
          },
        ],
        newBuilding: null,
      },
      isLoading: false,
    },
  },
}));

vi.mock('react-redux', () => ({
  useDispatch: () => vi.fn(),
  useSelector: (selector: (state: typeof mockState) => unknown) =>
    selector(mockState),
}));

vi.mock('@/utils/useRnbApi', () => ({
  useRnbApi: () => ({}),
}));

vi.mock('@/components/panel/GenericPanel', () => ({
  default: ({ body }: { body: unknown }) => body,
}));

vi.mock('../../components/contribution/BuildingInfo', () => ({
  default: ({ children }: { children: unknown }) => children,
}));

vi.mock('../../components/contribution/MergeSummary', () => ({
  default: () => null,
}));
vi.mock('../../components/contribution/HelpButton', () => ({
  default: () => null,
}));
vi.mock('@/components/Loader', () => ({ Loader: () => null }));
vi.mock('@codegouvfr/react-dsfr/Button', () => ({
  default: ({ children }: { children: unknown }) => children,
}));

describe('validation depuis l’édition', () => {
  // Le changement de candidat réinitialise le déverrouillage de la scission.
  it('verrouille à nouveau le formulaire quand le bâtiment à scinder change', () => {
    const unlockedState = editionReducer(
      undefined,
      editionActions.setSplitEditUnlocked(true),
    );

    const nextState = editionReducer(
      unlockedState,
      editionActions.setSplitCandidateAndLocation({
        rnb_id: 'PG46YY6YWCX8',
        location: [2.424, 48.8452],
      }),
    );

    expect(nextState.split.editUnlocked).toBe(false);
  });

  // Le panneau de fusion avertit si un bâtiment sélectionné est validé.
  describe('panneau de fusion', () => {
    beforeEach(() => {
      mockState.edition.merge.candidates = [
        {
          rnbId: 'UNVALIDATED',
          data: { rnb_id: 'UNVALIDATED', validated_by: [] },
        },
        {
          rnbId: 'VALIDATED',
          data: {
            rnb_id: 'VALIDATED',
            validated_by: [{ username: 'validator' }],
          },
        },
      ];
    });

    it('signale la suppression des validations si au moins un bâtiment sélectionné est validé', () => {
      const html = renderToStaticMarkup(createElement(MergePanel));

      expect(html).toContain(
        'Au moins un des bâtiments sélectionnés est validé. La fusion aura pour effet de supprimer toute validation existante.',
      );
    });

    it('n’affiche pas l’avertissement si aucun bâtiment sélectionné n’est validé', () => {
      mockState.edition.merge.candidates =
        mockState.edition.merge.candidates.map((candidate) => ({
          ...candidate,
          data: { ...candidate.data, validated_by: [] },
        }));

      const html = renderToStaticMarkup(createElement(MergePanel));

      expect(html).not.toContain(
        'Au moins un des bâtiments sélectionnés est validé.',
      );
    });
  });
});
