<script lang="ts">
  import type { CardDataEntry } from '#lib/types/index.ts';
  import { PERMISSION_OPTIONS } from '#lib/domain/card/taxonomy.ts';

  let {
    draftCard = $bindable<CardDataEntry>(),
    imageSrc = '',
    imageAriaLabel = '',
    noImageLabel = '',
    idLabel = '',
    aliasLabel = '',
    nameLabel = '',
    licenseLabel = '',
    onImageClick,
    onImageError,
  }: {
    draftCard: CardDataEntry;
    imageSrc?: string;
    imageAriaLabel?: string;
    noImageLabel?: string;
    idLabel?: string;
    aliasLabel?: string;
    nameLabel?: string;
    licenseLabel?: string;
    onImageClick: () => void;
    onImageError: (failedSrc: string) => void;
  } = $props();
</script>

<div class="basic-section">
  <div class="basic-top">
    <button
      type="button"
      class="mobile-image-picker"
      onclick={onImageClick}
      aria-label={imageAriaLabel}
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
    <div class="basic-meta">
      <div class="field-group">
        <label for="mobile-edit-id">{idLabel}</label>
        <input
          type="number"
          inputmode="numeric"
          pattern="[0-9]*"
          enterkeyhint="next"
          id="mobile-edit-id"
          bind:value={draftCard.code}
        />
      </div>
      <div class="field-group">
        <label for="mobile-edit-alias">{aliasLabel}</label>
        <input
          type="number"
          inputmode="numeric"
          pattern="[0-9]*"
          enterkeyhint="next"
          id="mobile-edit-alias"
          bind:value={draftCard.alias}
        />
      </div>
      <div class="field-group">
        <label for="mobile-edit-ot">{licenseLabel}</label>
        <select id="mobile-edit-ot" bind:value={draftCard.ot}>
          {#each PERMISSION_OPTIONS as opt}
            <option value={opt.value}>{opt.label}</option>
          {/each}
        </select>
      </div>
    </div>
  </div>

  <div class="field-group">
    <label for="mobile-edit-name">{nameLabel}</label>
    <input
      type="text"
      enterkeyhint="next"
      id="mobile-edit-name"
      bind:value={draftCard.name}
    />
  </div>
</div>

<style>
  .basic-section {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .basic-top {
    display: flex;
    gap: 12px;
    align-items: flex-start;
  }

  .mobile-image-picker {
    width: 104px;
    flex: 0 0 104px;
    aspect-ratio: 0.69;
    background: var(--bg-base);
    border: 1px dashed var(--border-color);
    border-radius: var(--control-radius-soft);
    padding: 2px;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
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

  .basic-meta {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .field-group {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .field-group label {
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
</style>
