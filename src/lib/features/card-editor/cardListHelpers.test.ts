import { describe, expect, test } from 'bun:test';
import { DEFAULT_SEARCH_FILTERS } from '#lib/types/index.ts';
import {
  buildActiveFilterChips,
  countActiveSearchFilters,
  formatCardMetaSummary,
  getCardTypeTone,
  hasActiveSearchFilters,
} from './cardListHelpers.ts';

describe('cardListHelpers', () => {
  test('counts and builds active filter chips', () => {
    const empty = { ...DEFAULT_SEARCH_FILTERS };
    expect(hasActiveSearchFilters(empty)).toBe(false);
    expect(countActiveSearchFilters(empty)).toBe(0);

    const active = {
      ...DEFAULT_SEARCH_FILTERS,
      atkMin: '2000',
      attribute: 'light',
      type: 'monster',
    };
    expect(hasActiveSearchFilters(active)).toBe(true);
    expect(countActiveSearchFilters(active)).toBe(3);
    const chips = buildActiveFilterChips(active, (k) => k);
    expect(chips.map((c) => c.key)).toEqual(['atkMin', 'type', 'attribute']);
  });

  test('resolves card type tone and formats mobile card summary', () => {
    expect(getCardTypeTone(0x21)).toBe('type-effect');
    expect(getCardTypeTone(0x4000021)).toBe('type-link');
    expect(getCardTypeTone(0x2)).toBe('type-spell');
    expect(getCardTypeTone(0x4)).toBe('type-trap');

    const summary = formatCardMetaSummary(
      {
        code: 89631139,
        alias: 0,
        ruleCode: 0,
        setcode: [],
        type: 0x11,
        level: 8,
        attribute: 0x10,
        race: 0x2000,
        attack: 3000,
        defense: 2500,
        ot: 3,
        name: 'Blue-Eyes White Dragon',
        desc: '',
        strings: [],
        category: 0,
        lscale: 0,
        rscale: 0,
        linkMarker: 0,
      },
      (k) => k.split('.').pop() ?? k,
    );
    expect(summary).toBe('89631139 · light · dragon · 8★');
  });
});
