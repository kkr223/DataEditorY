<script lang="ts">
  import { _ } from 'svelte-i18n';
  import type { CardDataEntry } from '#lib/types/index.ts';
  import {
    formatEditableScaleValue,
    formatEditableStatValue,
    getPackedLevel,
    parseEditableScaleInput,
    parseEditableStatInput,
  } from '#lib/domain/card/draft.ts';
  import { ATTRIBUTE_OPTIONS, RACE_OPTIONS, TYPE_MAP } from '#lib/domain/card/taxonomy.ts';
  import LinkMarkerField from './LinkMarkerField.svelte';

  let {
    draftCard = $bindable<CardDataEntry>(),
    isLink = false,
    isPend = false,
    attributeLabel = '',
    raceLabel = '',
    levelLabel = '',
    levelNoneLabel = '',
    atkLabel = '',
    defLabel = '',
    linkMarkersLabel = '',
    scaleLabel = '',
    scaleLeftLabel = '',
    scaleRightLabel = '',
    onUpdateDraftLevel,
    onUpdateDraftScale,
  }: {
    draftCard: CardDataEntry;
    isLink?: boolean;
    isPend?: boolean;
    attributeLabel?: string;
    raceLabel?: string;
    levelLabel?: string;
    levelNoneLabel?: string;
    atkLabel?: string;
    defLabel?: string;
    linkMarkersLabel?: string;
    scaleLabel?: string;
    scaleLeftLabel?: string;
    scaleRightLabel?: string;
    onUpdateDraftLevel: (nextLevel: number) => void;
    onUpdateDraftScale: (side: 'left' | 'right', nextScale: number) => void;
  } = $props();

  const isMonster = $derived((draftCard.type & TYPE_MAP.monster) !== 0);
  const attackInput = $derived(formatEditableStatValue(draftCard.attack));
  const defenseInput = $derived(isLink ? '0' : formatEditableStatValue(draftCard.defense));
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

  function toggleUnknownStat(field: 'attack' | 'defense') {
    if (field === 'defense' && isLink) return;
    draftCard[field] = draftCard[field] === -2 ? 0 : -2;
  }

  function handleScaleInput(side: 'left' | 'right', event: Event) {
    const target = event.currentTarget as HTMLInputElement;
    onUpdateDraftScale(
      side,
      parseEditableScaleInput(target.value, side === 'left' ? draftCard.lscale : draftCard.rscale),
    );
  }
</script>

<div class="stat-section">
  {#if isMonster}
    <div class="two-col">
      <div class="field-group">
        <label for="mobile-edit-attribute">{attributeLabel}</label>
        <select id="mobile-edit-attribute" bind:value={draftCard.attribute}>
          {#each ATTRIBUTE_OPTIONS as opt}
            <option value={opt.value}>{opt.key ? $_(opt.key) : opt.label}</option>
          {/each}
        </select>
      </div>
      <div class="field-group">
        <label for="mobile-edit-race">{raceLabel}</label>
        <select id="mobile-edit-race" bind:value={draftCard.race}>
          {#each RACE_OPTIONS as r}
            <option value={r.value}>{r.key ? $_(r.key) : ''}</option>
          {/each}
        </select>
      </div>
    </div>

    <div class="field-group">
      <label for="mobile-edit-level">{levelLabel}</label>
      <select
        id="mobile-edit-level"
        value={getPackedLevel(draftCard.level)}
        onchange={(e) => {
          onUpdateDraftLevel(parseInt((e.currentTarget as HTMLSelectElement).value, 10));
        }}
      >
        <option value={0}>{levelNoneLabel}</option>
        {#each Array.from({ length: 13 }, (_, i) => i + 1) as lvl}
          <option value={lvl}>{lvl}</option>
        {/each}
      </select>
    </div>

    <div class="two-col">
      <div class="field-group">
        <label for="mobile-edit-atk">{atkLabel}</label>
        <div class="stat-input-row">
          <input
            type="text"
            inputmode="text"
            id="mobile-edit-atk"
            value={attackInput}
            oninput={handleAttackInput}
          />
          <button
            type="button"
            class="unknown-btn"
            class:active={draftCard.attack === -2}
            onclick={() => toggleUnknownStat('attack')}
            aria-label="?"
          >?</button>
        </div>
      </div>

      {#if !isLink}
        <div class="field-group">
          <label for="mobile-edit-def">{defLabel}</label>
          <div class="stat-input-row">
            <input
              type="text"
              inputmode="text"
              id="mobile-edit-def"
              value={defenseInput}
              oninput={handleDefenseInput}
            />
            <button
              type="button"
              class="unknown-btn"
              class:active={draftCard.defense === -2}
              onclick={() => toggleUnknownStat('defense')}
              aria-label="?"
            >?</button>
          </div>
        </div>
      {/if}
    </div>

    {#if isPend}
      <div class="two-col">
        <div class="field-group">
          <label for="mobile-edit-lscale">{scaleLabel} ({scaleLeftLabel})</label>
          <input
            type="text"
            inputmode="numeric"
            id="mobile-edit-lscale"
            value={leftScaleInput}
            oninput={(e) => handleScaleInput('left', e)}
          />
        </div>
        <div class="field-group">
          <label for="mobile-edit-rscale">{scaleLabel} ({scaleRightLabel})</label>
          <input
            type="text"
            inputmode="numeric"
            id="mobile-edit-rscale"
            value={rightScaleInput}
            oninput={(e) => handleScaleInput('right', e)}
          />
        </div>
      </div>
    {/if}

    {#if isLink}
      <div class="field-group">
        <span class="group-label">{linkMarkersLabel}</span>
        <LinkMarkerField
          linkMarker={draftCard.linkMarker}
          size="touch"
          onToggle={(bit) => { draftCard.linkMarker ^= bit; }}
        />
      </div>
    {/if}
  {:else}
    <p class="non-monster-hint">{$_('mobile.stats_monster_only')}</p>
  {/if}
</div>

<style>
  .stat-section {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .two-col {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .field-group {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .field-group label,
  .group-label {
    font-size: var(--text-xs);
    color: var(--text-secondary);
    font-weight: 600;
  }

  .field-group input,
  .field-group select {
    width: 100%;
    min-height: 44px;
    padding: 8px 10px;
    font-size: var(--text-base);
  }

  .stat-input-row {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  .stat-input-row input {
    flex: 1;
    min-width: 0;
  }

  .unknown-btn {
    flex: 0 0 44px;
    height: 44px;
    border: 1px solid var(--border-color);
    border-radius: var(--control-radius);
    background: var(--bg-base);
    color: var(--text-secondary);
    font-weight: 700;
  }

  .unknown-btn.active {
    background: var(--accent-primary);
    border-color: var(--accent-primary);
    color: var(--text-on-accent);
  }

  .non-monster-hint {
    font-size: var(--text-sm);
    color: var(--text-secondary);
    padding: 8px 0;
  }
</style>
