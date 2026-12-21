<script lang="ts">
  import SetcodeField from '#lib/components/SetcodeField.svelte';

  let {
    label,
    slotIndices,
    hexes,
    options,
    knownValues,
    customLabel,
    onSelectChange,
    onHexChange,
  }: {
    label: string;
    slotIndices: readonly number[];
    hexes: string[];
    options: { value: string; label: string }[];
    knownValues: ReadonlySet<string>;
    customLabel: string;
    onSelectChange: (index: number, value: string) => void;
    onHexChange: (index: number, value: string) => void;
  } = $props();
</script>

<div class="fg">
  <span class="group-label">{label}</span>
  <div class="setcode-grid">
    {#each slotIndices as idx (idx)}
      <SetcodeField
        index={idx}
        hexValue={hexes[idx]}
        {options}
        {knownValues}
        {customLabel}
        {onSelectChange}
        {onHexChange}
      />
    {/each}
  </div>
</div>

<style>
  .fg {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 0.2rem;
  }

  .group-label {
    font-size: var(--text-sm);
    color: var(--text-secondary);
    font-weight: 600;
  }

  .setcode-grid {
    display: flex;
    flex-direction: column;
    gap: 6px;
    background: var(--bg-base);
    padding: 0.4rem;
    border-radius: var(--control-radius);
    border: 1px solid var(--border-color);
  }
</style>
