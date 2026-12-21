<script lang="ts">
  import { _ } from "svelte-i18n";
  import { disableAutofill } from "#lib/actions/disableAutofill.ts";
  import type { CardDataEntry } from "#lib/types/index.ts";
  import {
    formatEditableScaleValue,
    formatEditableStatValue,
    getPackedLevel,
    parseEditableScaleInput,
    parseEditableStatInput,
  } from "#lib/domain/card/draft.ts";
  import { ATTRIBUTE_OPTIONS, PERMISSION_OPTIONS, RACE_OPTIONS } from "#lib/domain/card/taxonomy.ts";
  import BasicFields from "./sections/BasicFields.svelte";
  import DescriptionField from "./sections/DescriptionField.svelte";
  import HintFields from "./sections/HintFields.svelte";
  import LinkMarkerField from "./sections/LinkMarkerField.svelte";
  import SetcodeFields from "./sections/SetcodeFields.svelte";
  import StatFields from "./sections/StatFields.svelte";
  import TypeFields from "./sections/TypeFields.svelte";

  let {
    draftCard = $bindable<CardDataEntry>(),
    presentation = "desktop",
    imageSrc = "",
    imageAriaLabel = "",
    imageTitle = "",
    noImageLabel = "",
    isLink = false,
    isPend = false,
    setcodeSlotIndices = [],
    setcodeHexes = [],
    popularSetcodes = [],
    popularSetcodeValues = new Set<string>(),
    customSetcodeLabel = "",
    idLabel = "",
    aliasLabel = "",
    nameLabel = "",
    licenseLabel = "",
    attributeLabel = "",
    raceLabel = "",
    levelLabel = "",
    levelNoneLabel = "",
    atkLabel = "",
    defLabel = "",
    typesLabel = "",
    descLabel = "",
    setcodesLabel = "",
    linkMarkersLabel = "",
    scaleLabel = "",
    scaleLeftLabel = "",
    scaleRightLabel = "",
    hintsLabel = "",
    onImageClick,
    onImageDoubleClick,
    onImageError,
    onSetcodeSelectChange,
    onSetcodeHexChange,
    onUpdateDraftLevel,
    onUpdateDraftScale,
  }: {
    draftCard: CardDataEntry;
    presentation?: "desktop" | "mobile";
    imageSrc?: string;
    imageAriaLabel?: string;
    imageTitle?: string;
    noImageLabel?: string;
    isLink?: boolean;
    isPend?: boolean;
    setcodeSlotIndices?: readonly number[];
    setcodeHexes?: string[];
    popularSetcodes?: { value: string; label: string }[];
    popularSetcodeValues?: ReadonlySet<string>;
    customSetcodeLabel?: string;
    idLabel?: string;
    aliasLabel?: string;
    nameLabel?: string;
    licenseLabel?: string;
    attributeLabel?: string;
    raceLabel?: string;
    levelLabel?: string;
    levelNoneLabel?: string;
    atkLabel?: string;
    defLabel?: string;
    typesLabel?: string;
    descLabel?: string;
    setcodesLabel?: string;
    linkMarkersLabel?: string;
    scaleLabel?: string;
    scaleLeftLabel?: string;
    scaleRightLabel?: string;
    hintsLabel?: string;
    onImageClick: () => void;
    onImageDoubleClick: (event: MouseEvent) => void;
    onImageError: (failedSrc: string) => void;
    onSetcodeSelectChange: (index: number, value: string) => void;
    onSetcodeHexChange: (index: number, value: string) => void;
    onUpdateDraftLevel: (nextLevel: number) => void;
    onUpdateDraftScale: (side: "left" | "right", nextScale: number) => void;
  } = $props();

  const attackInput = $derived(formatEditableStatValue(draftCard.attack));
  const defenseInput = $derived(isLink ? "0" : formatEditableStatValue(draftCard.defense));
  const leftScaleInput = $derived(formatEditableScaleValue(draftCard.lscale));
  const rightScaleInput = $derived(formatEditableScaleValue(draftCard.rscale));

  function handleAttackInput(event: Event) {
    const target = event.currentTarget as HTMLInputElement;
    draftCard.attack = parseEditableStatInput(target.value, draftCard.attack);
  }

  function handleDefenseInput(event: Event) {
    if (isLink) {
      draftCard.defense = 0;
      return;
    }
    const target = event.currentTarget as HTMLInputElement;
    draftCard.defense = parseEditableStatInput(target.value, draftCard.defense);
  }

  function handleScaleInput(side: "left" | "right", event: Event) {
    const target = event.currentTarget as HTMLInputElement;
    onUpdateDraftScale(
      side,
      parseEditableScaleInput(target.value, side === "left" ? draftCard.lscale : draftCard.rscale),
    );
  }
</script>

{#if presentation === "mobile"}
  <div class="mobile-sections" use:disableAutofill>
    <section id="section-basic" data-editor-section="basic" class="mobile-section">
      <BasicFields
        bind:draftCard
        {imageSrc}
        {imageAriaLabel}
        {noImageLabel}
        {idLabel}
        {aliasLabel}
        {nameLabel}
        {licenseLabel}
        {onImageClick}
        {onImageError}
      />
    </section>

    <section id="section-type" data-editor-section="type" class="mobile-section">
      <TypeFields
        typeValue={draftCard.type}
        label={typesLabel}
        layout="single"
        onChange={(nextType) => { draftCard.type = nextType; }}
      />
    </section>

    <section id="section-stats" data-editor-section="stats" class="mobile-section">
      <h3 class="section-heading">{$_("mobile.section_stats")}</h3>
      <StatFields
        bind:draftCard
        {isLink}
        {isPend}
        {attributeLabel}
        {raceLabel}
        {levelLabel}
        {levelNoneLabel}
        {atkLabel}
        {defLabel}
        {linkMarkersLabel}
        {scaleLabel}
        {scaleLeftLabel}
        {scaleRightLabel}
        {onUpdateDraftLevel}
        {onUpdateDraftScale}
      />
    </section>

    <section id="section-setcode" data-editor-section="setcode" class="mobile-section">
      <SetcodeFields
        label={setcodesLabel}
        slotIndices={setcodeSlotIndices}
        hexes={setcodeHexes}
        options={popularSetcodes}
        knownValues={popularSetcodeValues}
        customLabel={customSetcodeLabel}
        onSelectChange={onSetcodeSelectChange}
        onHexChange={onSetcodeHexChange}
      />
    </section>

    <section id="section-desc" data-editor-section="desc" class="mobile-section">
      <DescriptionField
        label={descLabel}
        bind:desc={draftCard.desc}
        layout="single"
      />
    </section>

    <section id="section-hints" data-editor-section="hints" class="mobile-section">
      <HintFields
        label={hintsLabel}
        bind:strings={draftCard.strings}
        category={draftCard.category}
        layout="single"
        onCategoryChange={(value) => { draftCard.category = value; }}
      />
    </section>
  </div>
{:else}
  <div class="editor-columns" use:disableAutofill>
    <div class="editor-col">
      <div class="card-top-row">
        <button
          class="image-picker"
          onclick={onImageClick}
          ondblclick={onImageDoubleClick}
          aria-label={imageAriaLabel}
          title={imageTitle}
        >
          {#if imageSrc}
            {#key imageSrc}
              <img
                src={imageSrc}
                alt="Card"
                class="card-img"
                onerror={() => onImageError(imageSrc)}
              />
            {/key}
          {:else}
            <div class="no-img">{noImageLabel}</div>
          {/if}
        </button>
        <div class="stats-beside-img">
          <div class="inline-field">
            <label for="edit-ot">{licenseLabel}</label>
            <select id="edit-ot" bind:value={draftCard.ot}>
              {#each PERMISSION_OPTIONS as opt}
                <option value={opt.value}>{opt.label}</option>
              {/each}
            </select>
          </div>
          <div class="inline-field">
            <label for="edit-attribute">{attributeLabel}</label>
            <select id="edit-attribute" bind:value={draftCard.attribute}>
              {#each ATTRIBUTE_OPTIONS as opt}
                <option value={opt.value}>{opt.key ? $_(opt.key) : opt.label}</option>
              {/each}
            </select>
          </div>
          <div class="inline-field">
            <label for="edit-race">{raceLabel}</label>
            <select id="edit-race" bind:value={draftCard.race}>
              {#each RACE_OPTIONS as r}
                <option value={r.value}>{r.key ? $_(r.key) : ""}</option>
              {/each}
            </select>
          </div>
          <div class="inline-field">
            <label for="edit-level">{levelLabel}</label>
            <select
              id="edit-level"
              value={getPackedLevel(draftCard.level)}
              onchange={(e) => {
                const t = e.target as HTMLSelectElement;
                onUpdateDraftLevel(parseInt(t.value, 10));
              }}
            >
              <option value={0}>{levelNoneLabel}</option>
              {#each Array.from({ length: 13 }, (_, i) => i + 1) as lvl}
                <option value={lvl}>{lvl}</option>
              {/each}
            </select>
          </div>
          <div class="compact-link-panel">
            <label class="compact-panel-label compact-panel-main-label compact-panel-value-label" for="edit-atk">{atkLabel}</label>
            <span class="compact-panel-label compact-panel-title" title={linkMarkersLabel}></span>
            <label class="compact-panel-label compact-panel-main-label compact-panel-value-label" for="edit-def">{defLabel}</label>

            <input
              class="compact-panel-input compact-panel-value-input"
              type="text"
              inputmode="numeric"
              id="edit-atk"
              value={attackInput}
              oninput={handleAttackInput}
            />

            <div class="compact-link-section">
              <LinkMarkerField
                linkMarker={draftCard.linkMarker}
                disabled={!isLink}
                size="compact"
                onToggle={(bit) => { draftCard.linkMarker ^= bit; }}
              />
            </div>

            <input
              class="compact-panel-input compact-panel-value-input"
              type="text"
              inputmode="numeric"
              id="edit-def"
              value={defenseInput}
              oninput={handleDefenseInput}
              disabled={isLink}
            />

            <div class="compact-scale-slot compact-scale-slot-left" class:disabled-opacity={!isPend} title={`${scaleLabel} ${scaleLeftLabel}`}>
              <label class="compact-panel-label compact-panel-scale-label compact-panel-label-center" for="edit-lscale" title={scaleLeftLabel}></label>
              <input
                class="compact-panel-input"
                type="text"
                inputmode="numeric"
                id="edit-lscale"
                disabled={!isPend}
                value={leftScaleInput}
                oninput={(event) => handleScaleInput("left", event)}
              />
            </div>
            <div class="compact-scale-slot compact-scale-slot-right" class:disabled-opacity={!isPend} title={`${scaleLabel} ${scaleRightLabel}`}>
              <label class="compact-panel-label compact-panel-scale-label compact-panel-label-center" for="edit-rscale" title={scaleRightLabel}></label>
              <input
                class="compact-panel-input"
                type="text"
                inputmode="numeric"
                id="edit-rscale"
                disabled={!isPend}
                value={rightScaleInput}
                oninput={(event) => handleScaleInput("right", event)}
              />
            </div>
          </div>
        </div>
      </div>

      <DescriptionField
        label={descLabel}
        bind:desc={draftCard.desc}
        layout="desktop"
      />
    </div>

    <div class="editor-col">
      <TypeFields
        typeValue={draftCard.type}
        label={typesLabel}
        layout="desktop"
        onChange={(nextType) => { draftCard.type = nextType; }}
      />

      <SetcodeFields
        label={setcodesLabel}
        slotIndices={setcodeSlotIndices}
        hexes={setcodeHexes}
        options={popularSetcodes}
        knownValues={popularSetcodeValues}
        customLabel={customSetcodeLabel}
        onSelectChange={onSetcodeSelectChange}
        onHexChange={onSetcodeHexChange}
      />

      <HintFields
        label={hintsLabel}
        bind:strings={draftCard.strings}
        category={draftCard.category}
        layout="desktop"
        onCategoryChange={(value) => { draftCard.category = value; }}
      />
    </div>
  </div>
{/if}

<style>
  .mobile-sections {
    flex: 1;
    overflow-y: auto;
    padding: 12px 16px 24px;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  .mobile-section {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--border-color);
  }

  .mobile-section:last-child {
    border-bottom: none;
    padding-bottom: 0;
  }

  .section-heading {
    font-size: var(--text-sm);
    color: var(--text-secondary);
    font-weight: 600;
  }

  .editor-columns {
    flex: 1;
    display: flex;
    overflow: hidden;
    min-height: 0;
    container-type: inline-size;
  }

  .editor-col {
    flex: 1 1 0;
    padding: 0.4rem 0.5rem;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .editor-col:first-child {
    flex: 1.08 1 0;
    border-right: 1px solid var(--border-color);
  }

  .editor-col:last-child {
    flex: 0.92 1 0;
  }

  @container (max-width: 759px) {
    .editor-columns {
      flex-direction: column;
      overflow-y: auto;
    }

    .editor-col {
      flex: none;
      overflow-y: visible;
    }

    .editor-col:first-child {
      border-right: none;
      border-bottom: 1px solid var(--border-color);
    }
  }

  .card-top-row {
    display: flex;
    gap: 0.4rem;
    margin-bottom: 0.3rem;
    align-items: flex-end;
  }

  .image-picker {
    width: 9.75rem;
    min-width: 9.75rem;
    aspect-ratio: 0.69;
    background: var(--bg-base);
    border: 1px dashed var(--border-color);
    border-radius: var(--control-radius);
    padding: 2px;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    transition: border-color 0.2s;
    align-self: auto;
  }

  @media (hover: hover) {
    .image-picker:hover {
      border-color: var(--accent-primary);
    }
  }

  .image-picker:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring-strong);
  }

  .card-img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .no-img {
    font-size: var(--text-2xl);
    opacity: 0.3;
  }

  .stats-beside-img {
    flex: 1 1 13.75rem;
    min-width: 13.75rem;
    display: flex;
    flex-direction: column;
    gap: 1px;
    justify-content: flex-start;
  }

  .compact-link-panel {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    grid-template-rows: auto auto auto auto;
    column-gap: 0.45rem;
    row-gap: 0.12rem;
    margin-top: auto;
    padding-top: 0.45rem;
    align-items: center;
  }

  .compact-panel-title {
    text-align: center;
    min-height: 0.82rem;
  }

  .compact-panel-label {
    font-size: var(--text-xs);
    margin: 0;
    line-height: 1;
  }

  .compact-panel-main-label {
    margin-bottom: 0.14rem;
  }

  .compact-panel-value-label {
    text-align: left;
    padding-left: 0.35rem;
  }

  .compact-panel-label-center {
    text-align: center;
  }

  .compact-panel-scale-label::before {
    display: inline-block;
    line-height: 1;
    color: var(--text-primary);
  }

  .compact-panel-scale-label[for="edit-lscale"]::before {
    content: "←";
  }

  .compact-panel-scale-label[for="edit-rscale"]::before {
    content: "→";
  }

  .compact-panel-input {
    text-align: center;
    min-height: 1.8rem;
    padding: 3px 6px;
  }

  .compact-panel-value-input {
    text-align: left;
  }

  .compact-panel-value-input::-webkit-outer-spin-button,
  .compact-panel-value-input::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  .compact-panel-value-input {
    -moz-appearance: textfield;
    appearance: textfield;
  }

  .compact-link-section {
    grid-column: 2;
    grid-row: 2 / 5;
    display: flex;
    justify-content: center;
  }

  .compact-scale-slot {
    display: flex;
    flex-direction: column;
    gap: 0.12rem;
    align-self: end;
  }

  .compact-scale-slot-left {
    grid-column: 1;
    grid-row: 4;
  }

  .compact-scale-slot-right {
    grid-column: 3;
    grid-row: 4;
  }

  .inline-field {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.3rem;
    padding: 0;
  }

  .inline-field label {
    min-width: 3.35rem;
    font-size: var(--text-sm);
    color: var(--text-secondary);
    text-align: left;
    margin: 0;
    flex-shrink: 0;
  }

  .inline-field select {
    flex: 1;
    width: 100%;
    min-width: 0;
    margin: 0;
  }

  label {
    font-size: var(--text-sm);
    color: var(--text-secondary);
    font-weight: 600;
  }

  input,
  select {
    width: 100%;
    background: var(--bg-base);
    color: var(--text-primary);
    border: 1px solid var(--border-color);
    border-radius: var(--control-radius);
    padding: 3px 6px;
    font-size: var(--text-base);
    transition: border-color 0.15s;
  }

  input:focus,
  select:focus {
    border-color: var(--accent-primary);
    box-shadow: var(--focus-ring);
    outline: none;
  }

  .disabled-opacity {
    opacity: 0.5;
    pointer-events: none;
  }

  .disabled-opacity input {
    cursor: not-allowed;
  }
</style>
