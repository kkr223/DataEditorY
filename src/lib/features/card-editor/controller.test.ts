import { describe, expect, test } from 'bun:test';
import type { CardDataEntry } from '#lib/types/index.ts';
import {
  buildSearchFiltersFromDraft,
  buildLoadedDraftState,
  createDraftUndoHistory,
  createCardImageInteractionController,
  createCardScriptGenerationController,
  createCardScriptGenerationState,
  isDraftDirty,
  pushDraftUndoHistory,
  resolvePageNavigationTarget,
  resolveSelectionNavigationTarget,
  shouldAutoCommitDraftForSelectionChange,
  stepBackDraftUndoHistory,
} from '#lib/features/card-editor/controller.ts';
import { createCardSnapshot, createEmptyCard } from '#lib/domain/card/draft.ts';
import { LINK_MARKER_NAME_TO_BIT, SUBTYPE_MAP, TYPE_MAP } from '#lib/domain/card/taxonomy.ts';
import { setPackedLevel } from '#lib/domain/card/draft.ts';

function createCard(overrides: Partial<CardDataEntry> = {}): CardDataEntry {
  return {
    code: 1000,
    alias: 0,
    setcode: [],
    type: 0,
    level: 4,
    race: 0,
    attribute: 0,
    attack: 1500,
    defense: 1200,
    lscale: 0,
    rscale: 0,
    linkMarker: 0,
    ot: 0,
    ruleCode: 0,
    category: 0,
    name: 'Test Card',
    desc: 'Test description',
    strings: Array.from({ length: 16 }, () => ''),
    ...overrides,
  };
}

describe('card editor controller helpers', () => {
  test('builds a loaded draft state from an existing card', () => {
    const card = createCard({ code: 1234 });
    const state = buildLoadedDraftState(card);

    expect(state.originalCardCode).toBe(1234);
    expect(state.lastSyncedSelectedId).toBe(1234);
    expect(state.lastLoadedCardSnapshot).toBe(createCardSnapshot(card));
    expect(state.draftCard).not.toBe(card);
    expect(state.draftCard.code).toBe(1234);
  });

  test('detects dirty state for edited existing drafts', () => {
    const card = createCard();

    expect(isDraftDirty({
      draftCard: card,
      originalCardCode: card.code,
      lastLoadedCardSnapshot: createCardSnapshot(card),
    })).toBe(false);

    expect(isDraftDirty({
      draftCard: { ...card, attack: 2000 },
      originalCardCode: card.code,
      lastLoadedCardSnapshot: createCardSnapshot(card),
    })).toBe(true);
  });

  test('treats a blank draft marked as search baseline as clean until edited again', () => {
    const queryDraft = { ...createEmptyCard(), desc: 'Draw 1 card.' };

    expect(isDraftDirty({
      draftCard: queryDraft,
      originalCardCode: null,
      lastLoadedCardSnapshot: '',
    })).toBe(true);

    const searchBaseline = createCardSnapshot(queryDraft);
    expect(isDraftDirty({
      draftCard: queryDraft,
      originalCardCode: null,
      lastLoadedCardSnapshot: searchBaseline,
    })).toBe(false);

    expect(isDraftDirty({
      draftCard: { ...queryDraft, name: 'Pot' },
      originalCardCode: null,
      lastLoadedCardSnapshot: searchBaseline,
    })).toBe(true);
  });

  test('records and steps back draft undo history without duplicating identical snapshots', () => {
    const initial = createCard({ attack: 1500 });
    const changed = createCard({ attack: 2000 });
    const changedAgain = createCard({ attack: 2500 });

    let history = createDraftUndoHistory(initial);
    history = pushDraftUndoHistory(history, changed);
    history = pushDraftUndoHistory(history, changed);
    history = pushDraftUndoHistory(history, changedAgain);

    expect(history).toHaveLength(3);

    const firstUndo = stepBackDraftUndoHistory(history);
    expect(firstUndo.card?.attack).toBe(2000);
    expect(firstUndo.history).toHaveLength(2);

    const secondUndo = stepBackDraftUndoHistory(firstUndo.history);
    expect(secondUndo.card?.attack).toBe(1500);
    expect(secondUndo.history).toHaveLength(1);

    const exhaustedUndo = stepBackDraftUndoHistory(secondUndo.history);
    expect(exhaustedUndo.card).toBeNull();
    expect(exhaustedUndo.history).toHaveLength(1);
  });

  test('builds draft search filters including zero stats and advanced rule fields', () => {
    const filters = buildSearchFiltersFromDraft(createCard({
      type: TYPE_MAP.monster | SUBTYPE_MAP.link | SUBTYPE_MAP.pendulum,
      attack: 0,
      defense: 0,
      level: 8,
      lscale: 2,
      rscale: 2,
      linkMarker: LINK_MARKER_NAME_TO_BIT.up | LINK_MARKER_NAME_TO_BIT.right,
      ot: 3,
    }));

    expect(filters.name).toBe('Test Card');
    expect(filters.atkMin).toBe('');
    expect(filters.atkMax).toBe('');
    expect(filters.defMin).toBe('');
    expect(filters.defMax).toBe('');
    expect(filters.type).toBe('monster');
    expect(filters.rule).toContain('ot = 3');
    expect(filters.rule).toContain('level = 8');
    expect(filters.rule).toContain('scale = 2');
    expect(filters.rule).toContain('rscale = 2');
    expect(filters.rule).toContain('linkmarker contains up');
    expect(filters.rule).toContain('linkmarker contains right');
  });

  test('infers monster search when dex search uses atk without an explicit main type', () => {
    const filters = buildSearchFiltersFromDraft(createCard({
      type: 0,
      attack: 1500,
      defense: 0,
      level: 0,
      attribute: 0,
      race: 0,
      linkMarker: 0,
      lscale: 0,
      rscale: 0,
      name: '',
      desc: '',
      code: 0,
    }));

    expect(filters.type).toBe('monster');
    expect(filters.atkMin).toBe('1500');
    expect(filters.atkMax).toBe('1500');
  });

  test('preserves DEX special atk/def values when searching from the draft editor', () => {
    const filters = buildSearchFiltersFromDraft(createCard({
      type: TYPE_MAP.monster,
      attack: -2,
      defense: -1,
      name: '',
      desc: '',
      code: 0,
    }));

    expect(filters.type).toBe('monster');
    expect(filters.atkMin).toBe('-2');
    expect(filters.atkMax).toBe('-2');
    expect(filters.defMin).toBe('-1');
    expect(filters.defMax).toBe('-1');
  });

  test('infers spell search when only quick-play is checked in the draft editor', () => {
    const filters = buildSearchFiltersFromDraft(createCard({
      type: SUBTYPE_MAP.quickplay,
      name: '',
      desc: '',
      code: 0,
      attack: 0,
      defense: 0,
      level: 0,
    }));

    expect(filters.type).toBe('spell');
    expect(filters.subtype).toBe('quickplay');
    expect(filters.rule).toContain('type contains spell');
    expect(filters.rule).toContain('type contains quickplay');
  });

  test('builds DEX-style bitwise type rules for multiple checked monster kinds', () => {
    const filters = buildSearchFiltersFromDraft(createCard({
      type: TYPE_MAP.monster | SUBTYPE_MAP.effect | SUBTYPE_MAP.tuner,
      name: '',
      desc: '',
      code: 0,
      attack: 0,
      defense: 0,
      level: 0,
    }));

    expect(filters.rule).toContain('type contains monster');
    expect(filters.rule).toContain('type contains effect');
    expect(filters.rule).toContain('type contains tuner');
  });

  test('does not force normal subtype when only spell is checked in the draft editor', () => {
    const filters = buildSearchFiltersFromDraft(createCard({
      type: TYPE_MAP.spell,
      name: '',
      desc: '',
      code: 0,
      attack: 0,
      defense: 0,
      level: 0,
    }));

    expect(filters.type).toBe('spell');
    expect(filters.subtype).toBe('');
    expect(filters.rule).toContain('type contains spell');
  });

  test('does not infer spell when only continuous is checked in the draft editor', () => {
    const filters = buildSearchFiltersFromDraft(createCard({
      type: SUBTYPE_MAP.continuous_spell,
      name: '',
      desc: '',
      code: 0,
      attack: 0,
      defense: 0,
      level: 0,
    }));

    expect(filters.type).toBe('');
    expect(filters.subtype).toBe('');
    expect(filters.rule).toContain('type contains continuous_spell');
    expect(filters.rule.includes('type contains spell')).toBe(false);
    expect(filters.rule.includes('type contains trap')).toBe(false);
  });

  test('infers monster search when only link is checked in the draft editor', () => {
    const filters = buildSearchFiltersFromDraft(createCard({
      type: SUBTYPE_MAP.link,
      name: '',
      desc: '',
      code: 0,
      attack: 0,
      defense: 0,
      level: 0,
      linkMarker: 0,
      lscale: 0,
      rscale: 0,
    }));

    expect(filters.type).toBe('monster');
    expect(filters.subtype).toBe('link');
    expect(filters.rule).toContain('type contains monster');
    expect(filters.rule).toContain('type contains link');
  });

  test('infers monster search when only pendulum is checked in the draft editor', () => {
    const filters = buildSearchFiltersFromDraft(createCard({
      type: SUBTYPE_MAP.pendulum,
      name: '',
      desc: '',
      code: 0,
      attack: 0,
      defense: 0,
      level: 0,
      lscale: 0,
      rscale: 0,
    }));

    expect(filters.type).toBe('monster');
    expect(filters.subtype).toBe('pendulum');
    expect(filters.rule).toContain('type contains monster');
    expect(filters.rule).toContain('type contains pendulum');
  });

  test('uses the unpacked level when pendulum edits store a packed level value', () => {
    const filters = buildSearchFiltersFromDraft(createCard({
      type: SUBTYPE_MAP.pendulum,
      level: setPackedLevel(8, 2, 3),
      lscale: 2,
      rscale: 3,
      name: '',
      desc: '',
      code: 0,
      attack: 0,
      defense: 0,
    }));

    expect(filters.type).toBe('monster');
    expect(filters.subtype).toBe('pendulum');
    expect(filters.rule).toContain('level = 8');
    expect(filters.rule).toContain('scale = 2');
    expect(filters.rule).toContain('rscale = 3');
    expect(filters.rule.includes(`level = ${setPackedLevel(8, 2, 3)}`)).toBe(false);
  });

  test('ignores default zero scales when pendulum search only fills one side', () => {
    const filters = buildSearchFiltersFromDraft(createCard({
      type: SUBTYPE_MAP.pendulum,
      lscale: 4,
      rscale: 0,
      name: '',
      desc: '',
      code: 0,
      attack: 0,
      defense: 0,
      level: 0,
    }));

    expect(filters.type).toBe('monster');
    expect(filters.rule).toContain('type contains pendulum');
    expect(filters.rule).toContain('scale = 4');
    expect(filters.rule.includes('rscale = 0')).toBe(false);
  });

  test('treats -1 pendulum scales as exact zero searches and ignores untouched zero scales', () => {
    const filters = buildSearchFiltersFromDraft(createCard({
      type: SUBTYPE_MAP.pendulum,
      lscale: -1,
      rscale: 0,
      name: '',
      desc: '',
      code: 0,
      attack: 0,
      defense: 0,
      level: 0,
    }));

    expect(filters.type).toBe('monster');
    expect(filters.rule).toContain('scale = 0');
    expect(filters.rule.includes('rscale = 0')).toBe(false);
  });

  test('infers link and pendulum search signals from markers and scales even without explicit type bits', () => {
    const filters = buildSearchFiltersFromDraft(createCard({
      type: 0,
      level: setPackedLevel(0, 4, 4),
      lscale: 4,
      rscale: 4,
      linkMarker: LINK_MARKER_NAME_TO_BIT.up | LINK_MARKER_NAME_TO_BIT.right,
      name: '',
      desc: '',
      code: 0,
      attack: 0,
      defense: 0,
    }));

    expect(filters.type).toBe('monster');
    expect(filters.rule).toContain('type contains monster');
    expect(filters.rule).toContain('type contains pendulum');
    expect(filters.rule).toContain('type contains link');
    expect(filters.rule).toContain('scale = 4');
    expect(filters.rule).toContain('rscale = 4');
    expect(filters.rule).toContain('linkmarker contains up');
    expect(filters.rule).toContain('linkmarker contains right');
  });

  test('resolves selection navigation targets from the current list', () => {
    const cards = [createCard({ code: 1 }), createCard({ code: 2 }), createCard({ code: 3 })];

    expect(resolveSelectionNavigationTarget({
      cards,
      selectedId: 2,
      delta: 1,
    })).toBe(3);

    expect(resolveSelectionNavigationTarget({
      cards,
      selectedId: null,
      delta: 1,
    })).toBe(2);

    expect(resolveSelectionNavigationTarget({
      cards,
      selectedId: 1,
      delta: -1,
    })).toBeNull();
  });

  test('resolves page navigation boundaries', () => {
    expect(resolvePageNavigationTarget({
      totalCards: 120,
      currentPage: 1,
      delta: 1,
      pageSize: 50,
    })).toBe(2);

    expect(resolvePageNavigationTarget({
      totalCards: 120,
      currentPage: 3,
      delta: 1,
      pageSize: 50,
    })).toBeNull();
  });

  test('does not auto-commit selection changes caused by an active draft commit', () => {
    expect(shouldAutoCommitDraftForSelectionChange({
      isDbLoaded: true,
      isCommittingDraft: true,
      selectedCardCode: 2000,
      lastSyncedSelectedId: 1000,
      isDraftDirty: true,
    })).toBe(false);

    expect(shouldAutoCommitDraftForSelectionChange({
      isDbLoaded: true,
      isCommittingDraft: false,
      selectedCardCode: 2000,
      lastSyncedSelectedId: 1000,
      isDraftDirty: true,
    })).toBe(true);

    // A dirty new-card draft must be committed before the selection changes,
    // otherwise typing a new card and clicking a row would silently discard it.
    expect(shouldAutoCommitDraftForSelectionChange({
      isDbLoaded: true,
      isCommittingDraft: false,
      selectedCardCode: 2000,
      lastSyncedSelectedId: null,
      isDraftDirty: true,
    })).toBe(true);

    expect(shouldAutoCommitDraftForSelectionChange({
      isDbLoaded: true,
      isCommittingDraft: false,
      selectedCardCode: 2000,
      lastSyncedSelectedId: null,
      isDraftDirty: false,
    })).toBe(false);
  });

  test('tracks script generation state through a controller boundary', () => {
    const state = createCardScriptGenerationState();
    const controller = createCardScriptGenerationController(state);
    const abortController = new AbortController();

    controller.setIsGenerating(true);
    controller.setStage('requesting_model');
    controller.setAbortController(abortController);

    expect(state.isGenerating).toBe(true);
    expect(state.stage).toBe('requesting_model');
    expect(state.abortController).toBe(abortController);

    controller.cancel();
    expect(abortController.signal.aborted).toBe(true);

    controller.reset();
    expect(state.isGenerating).toBe(false);
    expect(state.stage).toBe('');
    expect(state.abortController).toBeNull();
  });

  test('coordinates image click and preview state', async () => {
    const imageState = {
      previewOpen: false,
      picked: 0,
    };

    const controller = createCardImageInteractionController({
      clickDelayMs: 5,
      onPickImage: () => {
        imageState.picked += 1;
      },
      hasImageSrc: () => true,
      setPreviewOpen: (value) => {
        imageState.previewOpen = value;
      },
    });

    controller.handleImageClick();
    expect(controller.hasPendingClick()).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(imageState.picked).toBe(1);
    expect(controller.hasPendingClick()).toBe(false);

    controller.handleImageClick();
    controller.handleImageClick();
    controller.handleImageDoubleClick({
      preventDefault() {},
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(imageState.picked).toBe(1);
    expect(imageState.previewOpen).toBe(true);

    controller.closePreview();
    expect(imageState.previewOpen).toBe(false);
  });
});
