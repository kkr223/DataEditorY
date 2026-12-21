import { SUBTYPE_MAP, TYPE_MAP } from '#lib/domain/card/taxonomy.ts';

export type TypeOption = { bit: number; key: string };
export type TypeSection = {
  primaryBit: number;
  primaryKey: string;
  rows: TypeOption[][];
};

export const TYPE_SECTIONS: TypeSection[] = [
  {
    primaryBit: TYPE_MAP.monster,
    primaryKey: 'editor.subtype.monster',
    rows: [
      [
        { bit: TYPE_MAP.monster, key: 'editor.subtype.monster' },
        { bit: SUBTYPE_MAP.effect, key: 'editor.subtype.effect' },
        { bit: SUBTYPE_MAP.tuner, key: 'editor.subtype.tuner' },
        { bit: SUBTYPE_MAP.normal, key: 'editor.subtype.normal' },
        { bit: SUBTYPE_MAP.pendulum, key: 'editor.subtype.pendulum' },
      ],
      [
        { bit: SUBTYPE_MAP.ritual, key: 'editor.subtype.ritual' },
        { bit: SUBTYPE_MAP.fusion, key: 'editor.subtype.fusion' },
        { bit: SUBTYPE_MAP.synchro, key: 'editor.subtype.synchro' },
        { bit: SUBTYPE_MAP.xyz, key: 'editor.subtype.xyz' },
        { bit: SUBTYPE_MAP.link, key: 'editor.subtype.link' },
      ],
      [
        { bit: SUBTYPE_MAP.toon, key: 'editor.subtype.toon' },
        { bit: SUBTYPE_MAP.spirit, key: 'editor.subtype.spirit' },
        { bit: SUBTYPE_MAP.flip, key: 'editor.subtype.flip' },
        { bit: SUBTYPE_MAP.union, key: 'editor.subtype.union' },
        { bit: SUBTYPE_MAP.gemini, key: 'editor.subtype.gemini' },
      ],
      [
        { bit: SUBTYPE_MAP.spssummon, key: 'editor.subtype.spssummon' },
        { bit: SUBTYPE_MAP.token, key: 'editor.subtype.token' },
      ],
    ],
  },
  {
    primaryBit: TYPE_MAP.spell,
    primaryKey: 'editor.subtype.spell',
    rows: [[
      { bit: TYPE_MAP.spell, key: 'editor.subtype.spell' },
      { bit: SUBTYPE_MAP.quickplay, key: 'editor.subtype.quickplay' },
      { bit: SUBTYPE_MAP.equip, key: 'editor.subtype.equip' },
      { bit: SUBTYPE_MAP.field, key: 'editor.subtype.field' },
      { bit: SUBTYPE_MAP.ritual_spell, key: 'editor.subtype.ritual' },
    ]],
  },
  {
    primaryBit: TYPE_MAP.trap,
    primaryKey: 'editor.subtype.trap',
    rows: [[
      { bit: TYPE_MAP.trap, key: 'editor.subtype.trap' },
      { bit: SUBTYPE_MAP.continuous_trap, key: 'editor.subtype.continuous' },
      { bit: SUBTYPE_MAP.counter, key: 'editor.subtype.counter' },
    ]],
  },
];

export const SINGLE_LAYOUT_TYPE_SECTIONS: { primaryBit: number; options: TypeOption[] }[] = TYPE_SECTIONS.map((section) => {
  const options = section.rows.flat();
  if (section.primaryBit === TYPE_MAP.spell) {
    return {
      primaryBit: section.primaryBit,
      options: [
        options[0],
        options[1],
        { bit: SUBTYPE_MAP.continuous_spell, key: 'editor.subtype.continuous' },
        ...options.slice(2),
      ],
    };
  }
  return {
    primaryBit: section.primaryBit,
    options,
  };
});
