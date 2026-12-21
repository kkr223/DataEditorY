import type { CardDataEntry } from "#lib/types/index.ts";
import { getRarityFramePreset, resolveRarityEffect, YUGIOH_FRAME_STYLES, YUGIOH_RARITY_EFFECTS, type YugiohFrameStyle, type YugiohRarityEffect } from "yugioh-card-ts/document";
import { YUGIOH_LEVEL_ALIGNS, YUGIOH_LEVEL_STYLES, type YugiohLevelAlign, type YugiohLevelStyle } from "yugioh-card-ts/document";
import {
  convertCardDataToCardImageData,
  type CardImageBaseData,
  type CardImageLanguage,
} from "./adapter";
export type { CardImageLanguage } from "./adapter";

export type CardImageFormData = CardImageBaseData & {
  cardBorderCoverForeground: boolean | "auto";
  levelAlign: YugiohLevelAlign;
  levelStyle: YugiohLevelStyle;
  cardBorderStyle: YugiohFrameStyle;
  artBorderStyle: YugiohFrameStyle;
  effectBorderStyle: YugiohFrameStyle;
  rarityEffect: YugiohRarityEffect;
  nameBlock: boolean;
  foregroundImage: string;
  foregroundWidth: number;
  foregroundHeight: number;
  foregroundX: number;
  foregroundY: number;
  foregroundScale: number;
  foregroundRotation: number;
  foregroundCoverLevel: boolean;
  foregroundCoverAttribute: boolean;
  foregroundClipBelowEffectBox: boolean;
  rarityMaskImage: string;
  rarityMaskWidth: number;
  rarityMaskHeight: number;
  rarityMaskX: number;
  rarityMaskY: number;
  rarityMaskScale: number;
  rarityMaskEffectBox: boolean;
  rarityMaskArtwork: boolean;
  rarityMaskCoverName: boolean;
  rarityMaskCoverAttribute: boolean;
  rarityMaskCoverLevel: boolean;
  effectBlockEnabled: boolean;
  effectBlockX: number;
  effectBlockY: number;
  effectBlockWidth: number;
  effectBlockHeight: number;
  effectBlockColor: string;
  effectBlockOpacity: number;
  effectBlockBorderStyle: "none" | "default" | "colored";
  nameShadowColor: string;
  nameShadowGradient: boolean;
  nameShadowGradientColor1: string;
  nameShadowGradientColor2: string;
  mark25th: boolean;
};

export type CardImageConfigDocument = {
  kind: "dataeditory-card-image-config";
  version: 1;
  form: Partial<CardImageFormData>;
  exportScalePercent?: number;
  meta?: {
    cardCode?: number;
    cardName?: string;
    exportedAt?: string;
  };
};

type StringOption = {
  value: string;
  label?: string;
  labelKey?: string;
};

const DEFAULT_CARD_IMAGE_FORM_DATA: CardImageFormData = {
  cardBorderCoverForeground: "auto",
  levelAlign: "auto",
  levelStyle: "auto",
  cardBorderStyle: "auto",
  artBorderStyle: "auto",
  effectBorderStyle: "auto",
  rarityEffect: "auto",
  language: "sc",
  font: "",
  name: "",
  color: "",
  align: "left",
  gradient: false,
  gradientStroke: true,
  gradientColor1: "#999999",
  gradientColor2: "#ffffff",
  type: "monster",
  attribute: "",
  icon: "",
  image: "",
  cardType: "normal",
  pendulumType: "effect-pendulum",
  level: 0,
  rank: 0,
  pendulumScale: 0,
  pendulumDescription: "",
  monsterType: "",
  atkBar: true,
  atk: 0,
  def: 0,
  arrowList: [],
  description: "",
  firstLineCompress: false,
  descriptionAlign: false,
  descriptionZoom: 1,
  descriptionWeight: 0,
  package: "",
  password: "",
  copyright: "sc",
  laser: "",
  rare: "",
  twentieth: false,
  radius: true,
  scale: 1,
  nameBlock: false,
  foregroundImage: "",
  foregroundWidth: 0,
  foregroundHeight: 0,
  foregroundX: 697,
  foregroundY: 1015.5,
  foregroundScale: 1,
  foregroundRotation: 0,
  foregroundCoverLevel: true,
  foregroundCoverAttribute: true,
  foregroundClipBelowEffectBox: false,
  rarityMaskImage: "",
  rarityMaskWidth: 0,
  rarityMaskHeight: 0,
  rarityMaskX: 697,
  rarityMaskY: 1015.5,
  rarityMaskScale: 1,
  rarityMaskEffectBox: true,
  rarityMaskArtwork: false,
  rarityMaskCoverName: false,
  rarityMaskCoverAttribute: false,
  rarityMaskCoverLevel: false,
  effectBlockEnabled: false,
  effectBlockX: 77,
  effectBlockY: 1501,
  effectBlockWidth: 1239,
  effectBlockHeight: 427,
  effectBlockColor: "#f6f2e8",
  effectBlockOpacity: 0.78,
  effectBlockBorderStyle: "default",
  nameShadowColor: "",
  nameShadowGradient: false,
  nameShadowGradientColor1: "#1f2937",
  nameShadowGradientColor2: "#0f172a",
  mark25th: false,
};

export const CARD_IMAGE_FORM_KEYS = Object.freeze(
  Object.keys(DEFAULT_CARD_IMAGE_FORM_DATA) as Array<keyof CardImageFormData>,
);

export const CARD_IMAGE_LANGUAGE_OPTIONS: StringOption[] = [
  { value: "sc", labelKey: "editor.card_image_option.language.sc" },
  { value: "tc", labelKey: "editor.card_image_option.language.tc" },
  { value: "jp", labelKey: "editor.card_image_option.language.jp" },
  { value: "kr", labelKey: "editor.card_image_option.language.kr" },
  { value: "en", labelKey: "editor.card_image_option.language.en" },
  { value: "astral", labelKey: "editor.card_image_option.language.astral" },
];

export const CARD_IMAGE_FONT_OPTIONS: StringOption[] = [
  { value: "", labelKey: "editor.card_image_option.font.default" },
  { value: "custom1", labelKey: "editor.card_image_option.font.custom1" },
  { value: "custom2", labelKey: "editor.card_image_option.font.custom2" },
];

export const CARD_IMAGE_TYPE_OPTIONS: StringOption[] = [
  { value: "monster", labelKey: "editor.subtype.monster" },
  { value: "spell", labelKey: "editor.subtype.spell" },
  { value: "trap", labelKey: "editor.subtype.trap" },
  { value: "pendulum", labelKey: "editor.subtype.pendulum" },
];

export const CARD_IMAGE_CARD_TYPE_OPTIONS: StringOption[] = [
  { value: "normal", labelKey: "editor.subtype.normal" },
  { value: "effect", labelKey: "editor.subtype.effect" },
  { value: "ritual", labelKey: "editor.subtype.ritual" },
  { value: "fusion", labelKey: "editor.subtype.fusion" },
  { value: "synchro", labelKey: "editor.subtype.synchro" },
  { value: "xyz", labelKey: "editor.subtype.xyz" },
  { value: "link", labelKey: "editor.subtype.link" },
  { value: "token", labelKey: "editor.subtype.token" },
];

export const CARD_IMAGE_PENDULUM_TYPE_OPTIONS: StringOption[] = [
  { value: "normal-pendulum", labelKey: "editor.card_image_option.pendulum_type.normal" },
  { value: "effect-pendulum", labelKey: "editor.card_image_option.pendulum_type.effect" },
  { value: "ritual-pendulum", labelKey: "editor.card_image_option.pendulum_type.ritual" },
  { value: "fusion-pendulum", labelKey: "editor.card_image_option.pendulum_type.fusion" },
  { value: "synchro-pendulum", labelKey: "editor.card_image_option.pendulum_type.synchro" },
  { value: "xyz-pendulum", labelKey: "editor.card_image_option.pendulum_type.xyz" },
];

export const CARD_IMAGE_ATTRIBUTE_OPTIONS: StringOption[] = [
  { value: "", labelKey: "search.na" },
  { value: "dark", labelKey: "search.attributes.dark" },
  { value: "light", labelKey: "search.attributes.light" },
  { value: "earth", labelKey: "search.attributes.earth" },
  { value: "water", labelKey: "search.attributes.water" },
  { value: "fire", labelKey: "search.attributes.fire" },
  { value: "wind", labelKey: "search.attributes.wind" },
  { value: "divine", labelKey: "search.attributes.divine" },
];

export const CARD_IMAGE_ICON_OPTIONS: StringOption[] = [
  { value: "", labelKey: "search.na" },
  { value: "equip", labelKey: "editor.subtype.equip" },
  { value: "field", labelKey: "editor.subtype.field" },
  { value: "quick-play", labelKey: "editor.subtype.quickplay" },
  { value: "ritual", labelKey: "editor.subtype.ritual" },
  { value: "continuous", labelKey: "editor.subtype.continuous" },
  { value: "counter", labelKey: "editor.subtype.counter" },
];

export const CARD_IMAGE_RARE_OPTIONS: StringOption[] = [
  { value: "", labelKey: "search.na" },
  { value: "dt", labelKey: "editor.card_image_option.rare.dt" },
  { value: "ur", labelKey: "editor.card_image_option.rare.ur" },
  { value: "gr", labelKey: "editor.card_image_option.rare.gr" },
  { value: "hr", labelKey: "editor.card_image_option.rare.hr" },
  { value: "ser", labelKey: "editor.card_image_option.rare.ser" },
  { value: "gser", labelKey: "editor.card_image_option.rare.gser" },
  { value: "pser", labelKey: "editor.card_image_option.rare.pser" },
  { value: "pser2", labelKey: "editor.card_image_option.rare.pser2" },
  { value: "o", labelKey: "editor.card_image_option.rare.o" },
  { value: "grandmaster", labelKey: "editor.card_image_option.rare.grandmaster" },
];

export const CARD_IMAGE_FRAME_STYLE_OPTIONS: StringOption[] = [
  { value: "default", labelKey: "editor.card_image_frame_default" },
  { value: "silver", labelKey: "editor.card_image_frame_silver" },
  { value: "gold", labelKey: "editor.card_image_frame_gold" },
  { value: "color", labelKey: "editor.card_image_frame_color" },
  { value: "grandmaster", labelKey: "editor.card_image_frame_grandmaster" },
];

export const CARD_IMAGE_LEVEL_ALIGN_OPTIONS = YUGIOH_LEVEL_ALIGNS
  .filter(value => value !== "auto")
  .map(value => ({ value, labelKey: `editor.card_image_level_align_${value}` }));

export const CARD_IMAGE_LEVEL_STYLE_OPTIONS = YUGIOH_LEVEL_STYLES
  .filter(value => value !== "auto")
  .map(value => ({ value, labelKey: `editor.card_image_level_style_${value}` }));

export const CARD_IMAGE_RARITY_EFFECT_OPTIONS: StringOption[] = YUGIOH_RARITY_EFFECTS
  .filter(value => value !== "auto")
  .map(value => ({ value, labelKey: `editor.card_image_effect_option.${value}` }));

export const CARD_IMAGE_LASER_OPTIONS: StringOption[] = [
  { value: "", labelKey: "search.na" },
  { value: "laser1", labelKey: "editor.card_image_option.laser.laser1" },
  { value: "laser2", labelKey: "editor.card_image_option.laser.laser2" },
  { value: "laser3", labelKey: "editor.card_image_option.laser.laser3" },
  { value: "laser4", labelKey: "editor.card_image_option.laser.laser4" },
];

export const CARD_IMAGE_COPYRIGHT_OPTIONS: StringOption[] = [
  { value: "", labelKey: "search.na" },
  { value: "sc", labelKey: "editor.card_image_option.copyright.sc" },
  { value: "jp", labelKey: "editor.card_image_option.copyright.jp" },
  { value: "en", labelKey: "editor.card_image_option.copyright.en" },
  { value: "en-2020", labelKey: "editor.card_image_option.copyright.en-2020" },
  { value: "en-2020-1st", labelKey: "editor.card_image_option.copyright.en-2020-1st" },
  { value: "en-2020-limited", labelKey: "editor.card_image_option.copyright.en-2020-limited" },
];

export const CARD_IMAGE_EFFECT_BLOCK_BORDER_STYLE_OPTIONS: StringOption[] = [
  { value: "default", labelKey: "editor.card_image_effect_block_border_default" },
  { value: "colored", labelKey: "editor.card_image_effect_block_border_colored" },
  { value: "none", labelKey: "editor.card_image_effect_block_border_none" },
];

function coerceNumber(value: unknown, fallback: number): number {
  const next = Number(value);
  return Number.isFinite(next) ? next : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isOutFrameRarity(value: unknown): boolean {
  return String(value ?? "").trim().toLowerCase() === "o";
}

export function normalizeCardImageFormData(data: Partial<CardImageFormData>): CardImageFormData {
  const rare = String(data.rare ?? DEFAULT_CARD_IMAGE_FORM_DATA.rare);
  const outFrame = isOutFrameRarity(rare);
  const frames = getRarityFramePreset(rare, data.type);
  const frameStyle = (value: unknown, fallback: YugiohFrameStyle): YugiohFrameStyle =>
    value !== "auto" && YUGIOH_FRAME_STYLES.includes(value as YugiohFrameStyle)
      ? value as YugiohFrameStyle : fallback;
  return {
    ...DEFAULT_CARD_IMAGE_FORM_DATA,
    ...data,
    cardBorderCoverForeground: typeof data.cardBorderCoverForeground === "boolean"
      ? data.cardBorderCoverForeground : "auto",
    levelAlign: YUGIOH_LEVEL_ALIGNS.includes(data.levelAlign as YugiohLevelAlign) ? data.levelAlign! : "auto",
    levelStyle: YUGIOH_LEVEL_STYLES.includes(data.levelStyle as YugiohLevelStyle) ? data.levelStyle! : "auto",
    cardBorderStyle: frameStyle(data.cardBorderStyle, frames.cardBorderStyle),
    rarityEffect: resolveRarityEffect(rare, data.type ?? "monster", data.rarityEffect),
    artBorderStyle: frameStyle(data.artBorderStyle, frames.artBorderStyle),
    effectBorderStyle: frameStyle(data.effectBorderStyle,
      data.type !== "pendulum" && (outFrame || data.effectBlockBorderStyle === "colored")
        ? "color" : frames.effectBorderStyle),
    language: String(data.language ?? DEFAULT_CARD_IMAGE_FORM_DATA.language) as CardImageLanguage,
    font: String(data.font ?? DEFAULT_CARD_IMAGE_FORM_DATA.font),
    name: String(data.name ?? DEFAULT_CARD_IMAGE_FORM_DATA.name),
    color: String(data.color ?? DEFAULT_CARD_IMAGE_FORM_DATA.color),
    align: String(data.align ?? DEFAULT_CARD_IMAGE_FORM_DATA.align),
    gradient: Boolean(data.gradient ?? DEFAULT_CARD_IMAGE_FORM_DATA.gradient),
    gradientStroke: Boolean(data.gradientStroke ?? DEFAULT_CARD_IMAGE_FORM_DATA.gradientStroke),
    gradientColor1: String(data.gradientColor1 ?? DEFAULT_CARD_IMAGE_FORM_DATA.gradientColor1),
    gradientColor2: String(data.gradientColor2 ?? DEFAULT_CARD_IMAGE_FORM_DATA.gradientColor2),
    type: String(data.type ?? DEFAULT_CARD_IMAGE_FORM_DATA.type),
    attribute: String(data.attribute ?? DEFAULT_CARD_IMAGE_FORM_DATA.attribute),
    icon: String(data.icon ?? DEFAULT_CARD_IMAGE_FORM_DATA.icon),
    image: String(data.image ?? DEFAULT_CARD_IMAGE_FORM_DATA.image),
    cardType: String(data.cardType ?? DEFAULT_CARD_IMAGE_FORM_DATA.cardType),
    pendulumType: String(data.pendulumType ?? DEFAULT_CARD_IMAGE_FORM_DATA.pendulumType),
    level: coerceNumber(data.level, DEFAULT_CARD_IMAGE_FORM_DATA.level),
    rank: coerceNumber(data.rank, DEFAULT_CARD_IMAGE_FORM_DATA.rank),
    pendulumScale: coerceNumber(data.pendulumScale, DEFAULT_CARD_IMAGE_FORM_DATA.pendulumScale),
    pendulumDescription: String(data.pendulumDescription ?? DEFAULT_CARD_IMAGE_FORM_DATA.pendulumDescription),
    monsterType: String(data.monsterType ?? DEFAULT_CARD_IMAGE_FORM_DATA.monsterType),
    atkBar: Boolean(data.atkBar ?? DEFAULT_CARD_IMAGE_FORM_DATA.atkBar),
    atk: coerceNumber(data.atk, DEFAULT_CARD_IMAGE_FORM_DATA.atk),
    def: coerceNumber(data.def, DEFAULT_CARD_IMAGE_FORM_DATA.def),
    arrowList: Array.isArray(data.arrowList) ? [...data.arrowList] : [],
    description: String(data.description ?? DEFAULT_CARD_IMAGE_FORM_DATA.description),
    firstLineCompress: Boolean(data.firstLineCompress ?? DEFAULT_CARD_IMAGE_FORM_DATA.firstLineCompress),
    descriptionAlign: Boolean(data.descriptionAlign ?? DEFAULT_CARD_IMAGE_FORM_DATA.descriptionAlign),
    descriptionZoom: coerceNumber(data.descriptionZoom, DEFAULT_CARD_IMAGE_FORM_DATA.descriptionZoom),
    descriptionWeight: coerceNumber(data.descriptionWeight, DEFAULT_CARD_IMAGE_FORM_DATA.descriptionWeight),
    package: String(data.package ?? DEFAULT_CARD_IMAGE_FORM_DATA.package),
    password: String(data.password ?? DEFAULT_CARD_IMAGE_FORM_DATA.password),
    copyright: String(data.copyright ?? DEFAULT_CARD_IMAGE_FORM_DATA.copyright),
    laser: String(data.laser ?? DEFAULT_CARD_IMAGE_FORM_DATA.laser),
    rare,
    twentieth: Boolean(data.twentieth ?? DEFAULT_CARD_IMAGE_FORM_DATA.twentieth),
    radius: Boolean(data.radius ?? DEFAULT_CARD_IMAGE_FORM_DATA.radius),
    scale: coerceNumber(data.scale, DEFAULT_CARD_IMAGE_FORM_DATA.scale),
    nameBlock: Boolean(data.nameBlock ?? DEFAULT_CARD_IMAGE_FORM_DATA.nameBlock),
    foregroundImage: String(data.foregroundImage ?? DEFAULT_CARD_IMAGE_FORM_DATA.foregroundImage),
    foregroundWidth: coerceNumber(data.foregroundWidth, DEFAULT_CARD_IMAGE_FORM_DATA.foregroundWidth),
    foregroundHeight: coerceNumber(data.foregroundHeight, DEFAULT_CARD_IMAGE_FORM_DATA.foregroundHeight),
    foregroundX: coerceNumber(data.foregroundX, DEFAULT_CARD_IMAGE_FORM_DATA.foregroundX),
    foregroundY: coerceNumber(data.foregroundY, DEFAULT_CARD_IMAGE_FORM_DATA.foregroundY),
    foregroundScale: coerceNumber(data.foregroundScale, DEFAULT_CARD_IMAGE_FORM_DATA.foregroundScale),
    foregroundRotation: coerceNumber(data.foregroundRotation, DEFAULT_CARD_IMAGE_FORM_DATA.foregroundRotation),
    foregroundCoverLevel: Boolean(data.foregroundCoverLevel ?? DEFAULT_CARD_IMAGE_FORM_DATA.foregroundCoverLevel),
    foregroundCoverAttribute: Boolean(data.foregroundCoverAttribute ?? DEFAULT_CARD_IMAGE_FORM_DATA.foregroundCoverAttribute),
    foregroundClipBelowEffectBox: Boolean(data.foregroundClipBelowEffectBox ?? DEFAULT_CARD_IMAGE_FORM_DATA.foregroundClipBelowEffectBox),
    rarityMaskImage: String(data.rarityMaskImage ?? DEFAULT_CARD_IMAGE_FORM_DATA.rarityMaskImage),
    rarityMaskWidth: coerceNumber(data.rarityMaskWidth, DEFAULT_CARD_IMAGE_FORM_DATA.rarityMaskWidth),
    rarityMaskHeight: coerceNumber(data.rarityMaskHeight, DEFAULT_CARD_IMAGE_FORM_DATA.rarityMaskHeight),
    rarityMaskX: coerceNumber(data.rarityMaskX, DEFAULT_CARD_IMAGE_FORM_DATA.rarityMaskX),
    rarityMaskY: coerceNumber(data.rarityMaskY, DEFAULT_CARD_IMAGE_FORM_DATA.rarityMaskY),
    rarityMaskScale: coerceNumber(data.rarityMaskScale, DEFAULT_CARD_IMAGE_FORM_DATA.rarityMaskScale),
    rarityMaskEffectBox: Boolean(data.rarityMaskEffectBox ?? DEFAULT_CARD_IMAGE_FORM_DATA.rarityMaskEffectBox),
    rarityMaskArtwork: Boolean(data.rarityMaskArtwork ?? DEFAULT_CARD_IMAGE_FORM_DATA.rarityMaskArtwork),
    rarityMaskCoverName: Boolean(data.rarityMaskCoverName ?? DEFAULT_CARD_IMAGE_FORM_DATA.rarityMaskCoverName),
    rarityMaskCoverAttribute: Boolean(data.rarityMaskCoverAttribute ?? DEFAULT_CARD_IMAGE_FORM_DATA.rarityMaskCoverAttribute),
    rarityMaskCoverLevel: Boolean(data.rarityMaskCoverLevel ?? DEFAULT_CARD_IMAGE_FORM_DATA.rarityMaskCoverLevel),
    effectBlockEnabled: Boolean(data.effectBlockEnabled ?? (outFrame || DEFAULT_CARD_IMAGE_FORM_DATA.effectBlockEnabled)),
    effectBlockX: coerceNumber(data.effectBlockX, DEFAULT_CARD_IMAGE_FORM_DATA.effectBlockX),
    effectBlockY: coerceNumber(data.effectBlockY, DEFAULT_CARD_IMAGE_FORM_DATA.effectBlockY),
    effectBlockWidth: coerceNumber(data.effectBlockWidth, DEFAULT_CARD_IMAGE_FORM_DATA.effectBlockWidth),
    effectBlockHeight: coerceNumber(data.effectBlockHeight, DEFAULT_CARD_IMAGE_FORM_DATA.effectBlockHeight),
    effectBlockColor: String(data.effectBlockColor ?? DEFAULT_CARD_IMAGE_FORM_DATA.effectBlockColor),
    effectBlockOpacity: coerceNumber(data.effectBlockOpacity, DEFAULT_CARD_IMAGE_FORM_DATA.effectBlockOpacity),
    effectBlockBorderStyle: ["none", "default", "colored"].includes(String(data.effectBlockBorderStyle))
      ? data.effectBlockBorderStyle as CardImageFormData["effectBlockBorderStyle"]
      : outFrame ? "colored" : DEFAULT_CARD_IMAGE_FORM_DATA.effectBlockBorderStyle,
    nameShadowColor: String(data.nameShadowColor ?? DEFAULT_CARD_IMAGE_FORM_DATA.nameShadowColor),
    nameShadowGradient: Boolean(data.nameShadowGradient ?? DEFAULT_CARD_IMAGE_FORM_DATA.nameShadowGradient),
    nameShadowGradientColor1: String(data.nameShadowGradientColor1 ?? DEFAULT_CARD_IMAGE_FORM_DATA.nameShadowGradientColor1),
    nameShadowGradientColor2: String(data.nameShadowGradientColor2 ?? DEFAULT_CARD_IMAGE_FORM_DATA.nameShadowGradientColor2),
    mark25th: Boolean(data.mark25th ?? DEFAULT_CARD_IMAGE_FORM_DATA.mark25th),
  };
}

export function applyCardImageRarityDefaults(
  data: Partial<CardImageFormData>,
  rare: string,
): CardImageFormData {
  const leavingOutFrame = isOutFrameRarity(data.rare) && !isOutFrameRarity(rare);
  return normalizeCardImageFormData({
    ...data,
    rare,
    ...(isOutFrameRarity(rare)
      ? { effectBlockEnabled: true, effectBlockBorderStyle: "colored" as const }
      : leavingOutFrame
        ? {
            effectBlockEnabled: DEFAULT_CARD_IMAGE_FORM_DATA.effectBlockEnabled,
            effectBlockBorderStyle: DEFAULT_CARD_IMAGE_FORM_DATA.effectBlockBorderStyle,
          }
        : {}),
    ...getRarityFramePreset(rare, data.type),
    ...(isOutFrameRarity(rare) && data.type !== "pendulum" ? { effectBorderStyle: "color" as const } : {}),
  });
}

export function normalizeCardImageConfigDocument(value: unknown): CardImageConfigDocument {
  const input = value && typeof value === "object"
    ? value as Partial<CardImageConfigDocument>
    : {};
  const meta = input.meta && typeof input.meta === "object" ? input.meta : undefined;
  return {
    kind: "dataeditory-card-image-config",
    version: 1,
    form: normalizeCardImageFormData(input.form ?? {}),
    exportScalePercent: input.exportScalePercent,
    meta: meta
      ? {
          cardCode: Number.isFinite(Number(meta.cardCode)) ? Number(meta.cardCode) : undefined,
          cardName: typeof meta.cardName === "string" && meta.cardName.trim()
            ? meta.cardName
            : undefined,
          exportedAt: typeof meta.exportedAt === "string" ? meta.exportedAt : undefined,
        }
      : undefined,
  };
}

export function getCardImageLocaleDefaults(
  card: CardDataEntry,
  language: CardImageLanguage = "sc",
): CardImageFormData {
  return normalizeCardImageFormData(convertCardDataToCardImageData(card, {
    language,
    image: "",
    package: "",
    password: String(card.code ?? ""),
    copyright: language === "tc" || language === "astral" ? "sc" : language,
    laser: "",
    rare: "",
    twentieth: false,
    radius: true,
    scale: 1,
    firstLineCompress: false,
    descriptionAlign: false,
    descriptionZoom: 1,
    descriptionWeight: 0,
  }));
}

export function createCardImageFormData(
  card: CardDataEntry,
  language: CardImageLanguage = "sc",
): CardImageFormData {
  return getCardImageLocaleDefaults(card, language);
}

/** Upgrade only the exact Japanese type line generated by older editor versions. */
export function upgradeCardImageMonsterType(form: CardImageFormData, card: CardDataEntry): CardImageFormData {
  if (form.language !== "jp") return form;
  const monsterType = createCardImageFormData(card, "jp").monsterType;
  const legacyMonsterType = monsterType
    .replace(/\[([^()[\]]+)\([^()[\]]+\)\]/g, "$1")
    .replace(/族(?=／|$)/, "");
  if (!monsterType || form.monsterType !== legacyMonsterType) return form;
  return { ...form, monsterType };
}

const CDB_IMAGE_FORM_FIELDS = [
  "name", "type", "attribute", "icon", "cardType", "pendulumType", "level", "rank",
  "pendulumScale", "pendulumDescription", "monsterType", "atkBar", "atk", "def",
  "arrowList", "description", "firstLineCompress", "password",
] as const satisfies readonly (keyof CardImageFormData)[];

export function reloadCardImageFormFromCdb(form: CardImageFormData, card: CardDataEntry): CardImageFormData {
  const defaults = createCardImageFormData(card, form.language as CardImageLanguage);
  const fields = Object.fromEntries(CDB_IMAGE_FORM_FIELDS.map((key) => [key, defaults[key]]));
  return normalizeCardImageFormData({ ...form, ...fields });
}

export function serializeCardImageConfigDocument(input: {
  form: CardImageFormData;
}) {
  return JSON.stringify(normalizeCardImageFormData(input.form), null, 2);
}

export function parseCardImageConfigDocument(raw: string) {
  const parsed = JSON.parse(raw) as unknown;
  if (!isRecord(parsed)) {
    throw new Error("Card image config must be a JSON object");
  }

  const formSource = isRecord(parsed.form)
    ? parsed.form
    : parsed;

  return {
    form: normalizeCardImageFormData(formSource as Partial<CardImageFormData>),
    exportScalePercent: Number.isFinite(Number(parsed.exportScalePercent))
      ? Number(parsed.exportScalePercent)
      : null,
  };
}
