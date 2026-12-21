import {
  ATTRIBUTE_OPTIONS,
  getCardTypeKey,
  RACE_OPTIONS,
  SUBTYPE_MAP,
  TYPE_MAP,
} from '#lib/domain/card/taxonomy.ts';
import { getPackedLevel } from '#lib/domain/card/draft.ts';
import type { CardDataEntry, SearchFilters } from '#lib/types/index.ts';

export type FilterChip = {
  key: keyof SearchFilters;
  label: string;
  value: string;
};

export function hasActiveSearchFilters(filters: SearchFilters): boolean {
  return (
    filters.name !== '' ||
    filters.id !== '' ||
    filters.desc !== '' ||
    filters.nameOrDesc !== '' ||
    filters.imageFolderPath !== '' ||
    filters.deckText !== '' ||
    filters.rule !== '' ||
    filters.atkMin !== '' ||
    filters.atkMax !== '' ||
    filters.defMin !== '' ||
    filters.defMax !== '' ||
    filters.type !== '' ||
    filters.subtype !== '' ||
    filters.attribute !== '' ||
    filters.race !== '' ||
    filters.setcode1 !== '' ||
    filters.setcode2 !== '' ||
    filters.setcode3 !== '' ||
    filters.setcode4 !== ''
  );
}

export function countActiveSearchFilters(filters: SearchFilters): number {
  let count = 0;
  if (filters.id.trim()) count += 1;
  if (filters.name.trim()) count += 1;
  if (filters.desc.trim()) count += 1;
  if (filters.rule.trim()) count += 1;
  if (filters.atkMin.trim() || filters.atkMax.trim()) count += 1;
  if (filters.defMin.trim() || filters.defMax.trim()) count += 1;
  if (filters.type) count += 1;
  if (filters.subtype) count += 1;
  if (filters.attribute) count += 1;
  if (filters.race) count += 1;
  if (filters.setcode1.trim() || filters.setcode2.trim() || filters.setcode3.trim() || filters.setcode4.trim()) count += 1;
  if (filters.imageFolderPath.trim()) count += 1;
  if (filters.deckText.trim()) count += 1;
  return count;
}

export function buildActiveFilterChips(
  filters: SearchFilters,
  t: (key: string) => string,
): FilterChip[] {
  const chips: FilterChip[] = [];
  const add = (key: keyof SearchFilters, label: string, value: string) => {
    if (value.trim()) chips.push({ key, label, value: value.trim() });
  };

  add('nameOrDesc', t('search.quick_search'), filters.nameOrDesc);
  add('id', t('search.id_alias'), filters.id);
  add('name', t('search.name'), filters.name);
  add('desc', t('search.desc'), filters.desc);
  add('rule', t('search.rule'), filters.rule);
  add('atkMin', `${t('search.atk')} ≥`, filters.atkMin);
  add('atkMax', `${t('search.atk')} ≤`, filters.atkMax);
  add('defMin', `${t('search.def')} ≥`, filters.defMin);
  add('defMax', `${t('search.def')} ≤`, filters.defMax);
  add('type', t('search.type'), filters.type ? t(`search.types.${filters.type}`) : '');
  add('subtype', t('search.subtype'), filters.subtype);
  add('attribute', t('search.attribute'), filters.attribute ? t(`search.attributes.${filters.attribute}`) : '');
  add('race', t('search.race'), filters.race ? t(`search.races.${filters.race}`) : '');
  add('setcode1', `${t('search.setcodes')} 1`, filters.setcode1);
  add('setcode2', `${t('search.setcodes')} 2`, filters.setcode2);
  add('setcode3', `${t('search.setcodes')} 3`, filters.setcode3);
  add('setcode4', `${t('search.setcodes')} 4`, filters.setcode4);
  add('imageFolderPath', t('search.image_folder'), filters.imageFolderPath);
  add('deckText', t('search.deck_text'), filters.deckText ? t('search.deck_text') : '');
  return chips;
}

export function getCardTypeTone(type: number): string {
  if (type & TYPE_MAP.monster) {
    if (type & SUBTYPE_MAP.link) return 'type-link';
    if (type & SUBTYPE_MAP.xyz) return 'type-xyz';
    if (type & SUBTYPE_MAP.synchro) return 'type-synchro';
    if (type & SUBTYPE_MAP.fusion) return 'type-fusion';
    if (type & SUBTYPE_MAP.ritual) return 'type-ritual';
    if (type & SUBTYPE_MAP.pendulum) return 'type-pendulum';
    if (type & SUBTYPE_MAP.token) return 'type-token';
    if (type & SUBTYPE_MAP.effect) return 'type-effect';
    return 'type-monster';
  }

  if (type & TYPE_MAP.spell) return 'type-spell';
  if (type & TYPE_MAP.trap) return 'type-trap';
  return 'type-default';
}

export function formatCardMetaSummary(card: CardDataEntry, t: (key: string) => string): string {
  const parts: string[] = [String(card.code)];
  if ((card.type & TYPE_MAP.monster) !== 0) {
    const attrOpt = ATTRIBUTE_OPTIONS.find((opt) => opt.value === card.attribute && opt.value !== 0);
    if (attrOpt?.key) parts.push(t(attrOpt.key));
    const raceOpt = RACE_OPTIONS.find((opt) => opt.value === card.race && opt.value !== 0);
    if (raceOpt?.key) parts.push(t(raceOpt.key));
    const level = getPackedLevel(card.level);
    if ((card.type & SUBTYPE_MAP.link) !== 0) {
      parts.push(`LINK-${level}`);
    } else if (level > 0) {
      parts.push(`${level}★`);
    }
  } else {
    parts.push(t(getCardTypeKey(card.type)));
  }
  return parts.join(' · ');
}
