<script lang="ts">
  import { _, locale } from 'svelte-i18n';
  import { SINGLE_LAYOUT_TYPE_SECTIONS, TYPE_SECTIONS } from './cardTypeSections.ts';

  let {
    typeValue,
    label,
    layout = 'desktop',
    onChange,
  }: {
    typeValue: number;
    label: string;
    layout?: 'desktop' | 'single';
    onChange: (nextType: number) => void;
  } = $props();

  const isEnglishLocale = $derived(($locale ?? '').startsWith('en'));

  function toggleBit(bit: number, checked: boolean) {
    onChange(checked ? typeValue | bit : typeValue & ~bit);
  }
</script>

{#if layout === 'single'}
  <div class="single-type-group">
    <span class="group-label">{label}</span>
    <div class="single-type-sections">
      {#each SINGLE_LAYOUT_TYPE_SECTIONS as section, sectionIndex (section.primaryBit)}
        <div class="single-type-section" class:with-separator={sectionIndex > 0}>
          <div class="subtype-chips">
            {#each section.options as option (`${section.primaryBit}-${option.bit}`)}
              {@const checked = (typeValue & option.bit) !== 0}
              {@const isPrimary = option.bit === section.primaryBit}
              <button
                type="button"
                class="subtype-chip"
                class:primary={isPrimary}
                class:active={checked}
                aria-pressed={checked}
                onclick={() => toggleBit(option.bit, !checked)}
              >
                {$_(option.key)}
              </button>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  </div>
{:else}
  <div class="fg">
    <span class="group-label">{label}</span>
    <div class="type-sections">
      {#each TYPE_SECTIONS as section, sectionIndex}
        <div class="type-section" class:with-separator={sectionIndex > 0}>
          {#each section.rows as row}
            <div class="type-row">
              {#each row as option}
                <label class="checkbox-label" class:checkbox-label-condensed={isEnglishLocale}>
                  <input
                    type="checkbox"
                    checked={(typeValue & option.bit) !== 0}
                    onchange={(e) => {
                      toggleBit(option.bit, (e.target as HTMLInputElement).checked);
                    }}
                  />
                  {$_(option.key)}
                </label>
              {/each}
            </div>
          {/each}
        </div>
      {/each}
    </div>
  </div>
{/if}

<style>
  .fg {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-bottom: 0.2rem;
  }

  .group-label {
    font-size: var(--text-sm);
    color: var(--text-secondary);
    font-weight: 600;
  }

  .type-sections {
    display: flex;
    flex-direction: column;
    gap: 0.533rem;
    background: var(--bg-base);
    padding: 0.533rem 0.667rem;
    border-radius: var(--control-radius);
    border: 1px solid var(--border-color);
  }

  .type-section {
    display: flex;
    flex-direction: column;
    gap: 0.533rem;
  }

  .type-section.with-separator {
    border-top: 1px solid var(--border-color);
    padding-top: 0.533rem;
  }

  .type-row {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0.267rem 0.8rem;
  }

  .checkbox-label {
    display: flex;
    align-items: center;
    gap: 0.333rem;
    cursor: pointer;
    user-select: none;
    font-size: var(--text-sm);
    color: var(--text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .checkbox-label input {
    width: auto;
    accent-color: var(--accent-primary);
    margin: 0;
  }

  .checkbox-label-condensed {
    font-size: var(--text-xs);
    letter-spacing: -0.02em;
    font-stretch: condensed;
  }

  .single-type-group {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .single-type-sections {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .single-type-section.with-separator {
    border-top: 1px solid var(--border-color);
    padding-top: 10px;
  }

  .subtype-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .subtype-chip {
    min-height: 36px;
    padding: 6px 12px;
    border: 1px solid var(--border-color);
    border-radius: var(--control-radius-pill);
    background: var(--bg-base);
    color: var(--text-secondary);
    font-size: var(--text-sm);
    font-weight: 500;
  }

  .subtype-chip.primary {
    font-weight: 600;
    color: var(--text-primary);
  }

  .subtype-chip.active {
    background: var(--accent-soft-bg);
    border-color: var(--accent-primary);
    color: var(--text-primary);
    font-weight: 600;
  }

  .subtype-chip.primary.active {
    background: var(--accent-primary);
    border-color: var(--accent-primary);
    color: var(--text-on-accent);
  }
</style>
