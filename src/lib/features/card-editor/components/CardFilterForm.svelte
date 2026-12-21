<script lang="ts">
  import { _ } from 'svelte-i18n';
  import { RACE_OPTIONS } from '#lib/domain/card/taxonomy.ts';
  import type { SearchFilters } from '#lib/types/index.ts';

  const RACE_FILTER_OPTIONS = RACE_OPTIONS
    .filter((option) => option.value !== 0 && option.key)
    .map((option) => ({
      value: option.key!.replace('search.races.', ''),
      key: option.key!,
    }));

  let {
    filters = $bindable<SearchFilters>(),
    searchError = '',
    showImageFolder = true,
    layout = 'desktop',
    onClearError,
    onKeydown,
    onPickImageFolder,
    onImportDeckText,
  }: {
    filters: SearchFilters;
    searchError?: string;
    showImageFolder?: boolean;
    layout?: 'desktop' | 'mobile';
    onClearError?: () => void;
    onKeydown?: (event: KeyboardEvent) => void;
    onPickImageFolder?: () => void | Promise<void>;
    onImportDeckText?: () => void | Promise<void>;
  } = $props();
</script>

<div class="filter-form" class:mobile-filter-form={layout === 'mobile'}>
  <div class="form-row">
    <div class="form-group">
      <label for="search-id">{$_('search.id_alias')}</label>
      <input
        type="text"
        inputmode={layout === 'mobile' ? 'numeric' : undefined}
        id="search-id"
        bind:value={filters.id}
        onkeydown={onKeydown}
      />
    </div>
    <div class="form-group flex-2">
      <label for="search-desc">{$_('search.desc')}</label>
      <input type="text" id="search-desc" bind:value={filters.desc} onkeydown={onKeydown} />
    </div>
  </div>

  <div class="form-row">
    <div class="form-group flex-2">
      <label for="search-rule">{$_('search.rule')}</label>
      <input
        type="text"
        id="search-rule"
        placeholder={$_('search.rule_placeholder')}
        bind:value={filters.rule}
        class:input-error={searchError !== ''}
        oninput={() => onClearError?.()}
        onkeydown={onKeydown}
      />
      {#if searchError !== ''}
        <div class="input-error-bubble" role="alert">{searchError}</div>
      {/if}
    </div>
  </div>

  <div class="form-row">
    <div class="form-group">
      <span class="group-label">{$_('search.atk')}</span>
      <div class="range-inputs">
        <input type="text" inputmode="numeric" placeholder={$_('search.atk_min')} bind:value={filters.atkMin} />
        <span class="range-sep">~</span>
        <input type="text" inputmode="numeric" placeholder={$_('search.atk_max')} bind:value={filters.atkMax} />
      </div>
    </div>
    <div class="form-group">
      <span class="group-label">{$_('search.def')}</span>
      <div class="range-inputs">
        <input type="text" inputmode="numeric" placeholder={$_('search.def_min')} bind:value={filters.defMin} />
        <span class="range-sep">~</span>
        <input type="text" inputmode="numeric" placeholder={$_('search.def_max')} bind:value={filters.defMax} />
      </div>
    </div>
  </div>

  <div class="form-row">
    <div class="form-group">
      <label for="search-type">{$_('search.type')}</label>
      <select id="search-type" bind:value={filters.type} onchange={() => { filters.subtype = ''; }}>
        <option value="">{$_('search.na')}</option>
        <option value="monster">{$_('search.types.monster')}</option>
        <option value="spell">{$_('search.types.spell')}</option>
        <option value="trap">{$_('search.types.trap')}</option>
      </select>
    </div>
    <div class="form-group">
      <label for="search-subtype">{$_('search.subtype')}</label>
      <select id="search-subtype" bind:value={filters.subtype}>
        <option value="">{$_('search.na')}</option>
        {#if filters.type === 'monster'}
          <option value="normal">{$_('search.subtypes_monster.normal')}</option>
          <option value="effect">{$_('search.subtypes_monster.effect')}</option>
          <option value="ritual">{$_('search.subtypes_monster.ritual')}</option>
          <option value="fusion">{$_('search.subtypes_monster.fusion')}</option>
          <option value="synchro">{$_('search.subtypes_monster.synchro')}</option>
          <option value="xyz">{$_('search.subtypes_monster.xyz')}</option>
          <option value="pendulum">{$_('search.subtypes_monster.pendulum')}</option>
          <option value="link">{$_('search.subtypes_monster.link')}</option>
          <option value="spirit">{$_('search.subtypes_monster.spirit')}</option>
          <option value="union">{$_('search.subtypes_monster.union')}</option>
          <option value="gemini">{$_('search.subtypes_monster.gemini')}</option>
          <option value="tuner">{$_('search.subtypes_monster.tuner')}</option>
          <option value="flip">{$_('search.subtypes_monster.flip')}</option>
          <option value="toon">{$_('search.subtypes_monster.toon')}</option>
          <option value="token">{$_('search.subtypes_monster.token')}</option>
          <option value="spssummon">{$_('search.subtypes_monster.spssummon')}</option>
        {:else if filters.type === 'spell'}
          <option value="normal">{$_('search.subtypes_spell.normal')}</option>
          <option value="quickplay">{$_('search.subtypes_spell.quickplay')}</option>
          <option value="continuous_spell">{$_('search.subtypes_spell.continuous')}</option>
          <option value="equip">{$_('search.subtypes_spell.equip')}</option>
          <option value="field">{$_('search.subtypes_spell.field')}</option>
          <option value="ritual_spell">{$_('search.subtypes_spell.ritual')}</option>
        {:else if filters.type === 'trap'}
          <option value="normal">{$_('search.subtypes_trap.normal')}</option>
          <option value="continuous_trap">{$_('search.subtypes_trap.continuous')}</option>
          <option value="counter">{$_('search.subtypes_trap.counter')}</option>
        {/if}
      </select>
    </div>
  </div>

  <div class="form-row">
    <div class="form-group">
      <label for="search-attribute">{$_('search.attribute')}</label>
      <select id="search-attribute" bind:value={filters.attribute}>
        <option value="">{$_('search.na')}</option>
        <option value="light">{$_('search.attributes.light')}</option>
        <option value="dark">{$_('search.attributes.dark')}</option>
        <option value="water">{$_('search.attributes.water')}</option>
        <option value="fire">{$_('search.attributes.fire')}</option>
        <option value="earth">{$_('search.attributes.earth')}</option>
        <option value="wind">{$_('search.attributes.wind')}</option>
        <option value="divine">{$_('search.attributes.divine')}</option>
      </select>
    </div>
    <div class="form-group">
      <label for="search-race">{$_('search.race')}</label>
      <select id="search-race" bind:value={filters.race}>
        <option value="">{$_('search.na')}</option>
        {#each RACE_FILTER_OPTIONS as r}
          <option value={r.value}>{$_(r.key)}</option>
        {/each}
      </select>
    </div>
  </div>

  <div class="form-group">
    <span class="group-label">{$_('search.setcodes')}</span>
    <div class="setcode-search-grid">
      {#each [0, 1, 2, 3] as idx (idx)}
        <div class="setcode-search-input">
          <span class="setcode-prefix">0x</span>
          <input
            type="text"
            value={
              idx === 0 ? filters.setcode1 :
              idx === 1 ? filters.setcode2 :
              idx === 2 ? filters.setcode3 :
              filters.setcode4
            }
            oninput={(event) => {
              const value = (event.currentTarget as HTMLInputElement).value;
              if (idx === 0) filters.setcode1 = value;
              else if (idx === 1) filters.setcode2 = value;
              else if (idx === 2) filters.setcode3 = value;
              else filters.setcode4 = value;
            }}
            maxlength="4"
            placeholder="0000"
          />
        </div>
      {/each}
    </div>
  </div>

  {#if showImageFolder}
    <div class="form-row">
      <div class="form-group flex-2">
        <label for="search-image-folder">{$_('search.image_folder')}</label>
        <div class="source-input-row">
          <input
            type="text"
            id="search-image-folder"
            bind:value={filters.imageFolderPath}
            placeholder={$_('search.image_folder_placeholder')}
          />
          {#if onPickImageFolder}
            <button class="btn-secondary source-picker" type="button" onclick={() => void onPickImageFolder()}>
              {$_('search.pick_folder')}
            </button>
          {/if}
        </div>
      </div>
    </div>
  {/if}

  <div class="form-row">
    <div class="form-group flex-2">
      <label for="search-deck-text">{$_('search.deck_text')}</label>
      <div class="source-textarea-actions">
        <textarea
          id="search-deck-text"
          rows="4"
          bind:value={filters.deckText}
          placeholder={$_('search.deck_text_placeholder')}
        ></textarea>
        {#if onImportDeckText}
          <button class="btn-secondary source-picker" type="button" onclick={() => void onImportDeckText()}>
            {$_('search.import_ydk')}
          </button>
        {/if}
      </div>
    </div>
  </div>
</div>

<style>
  .filter-form {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .mobile-filter-form {
    gap: 14px;
  }

  .form-row {
    display: flex;
    gap: 8px;
  }

  .mobile-filter-form .form-row {
    flex-direction: column;
    gap: 12px;
  }

  .form-group {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .flex-2 {
    flex: 2;
  }

  label,
  .group-label {
    font-size: var(--text-xs);
    color: var(--text-secondary);
    font-weight: 600;
  }

  input,
  select,
  textarea {
    width: 100%;
    padding: 4px 6px;
    font-size: var(--text-sm);
    background-color: var(--bg-base);
    color: var(--text-primary);
    border: 1px solid var(--border-color);
    border-radius: var(--control-radius);
  }

  .mobile-filter-form input,
  .mobile-filter-form select,
  .mobile-filter-form textarea {
    min-height: 44px;
    padding: 8px 10px;
    font-size: var(--text-base);
  }

  .range-inputs {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .range-sep {
    color: var(--text-secondary);
    font-size: var(--text-xs);
  }

  .setcode-search-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px;
  }

  .mobile-filter-form .setcode-search-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .setcode-search-input {
    display: flex;
    align-items: center;
    background-color: var(--bg-base);
    border: 1px solid var(--border-color);
    border-radius: var(--control-radius);
    overflow: hidden;
  }

  .setcode-prefix {
    padding: 0 4px;
    font-size: var(--text-xs);
    color: var(--text-secondary);
    background-color: var(--bg-surface);
    border-right: 1px solid var(--border-color);
    font-family: var(--font-mono);
  }

  .setcode-search-input input {
    border: none;
    border-radius: 0;
    padding: 4px;
    font-family: var(--font-mono);
  }

  .source-input-row {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  .source-textarea-actions {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: flex-start;
  }

  .source-picker {
    padding: 5px 10px;
    border-radius: var(--control-radius);
    background-color: var(--bg-surface-active);
    color: var(--text-primary);
    font-size: var(--text-sm);
    white-space: nowrap;
  }

  .mobile-filter-form .source-picker {
    min-height: 44px;
    padding: 8px 14px;
  }

  .input-error {
    border-color: var(--state-danger-fg) !important;
  }

  .input-error-bubble {
    font-size: var(--text-xs);
    color: var(--state-danger-fg);
    margin-top: 2px;
  }
</style>
