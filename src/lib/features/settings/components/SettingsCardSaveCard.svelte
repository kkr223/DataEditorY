<script lang="ts">
  export let title = '';
  export let description = '';
  export let copyImageLabel = '';
  export let copyImageHint = '';
  export let copyScriptLabel = '';
  export let copyScriptHint = '';
  export let copyImageOnSaveAs = true;
  export let copyScriptOnSaveAs = true;
  export let onCopyImageChange: (value: boolean) => void = () => {};
  export let onCopyScriptChange: (value: boolean) => void = () => {};
</script>

<div class="sp-card">
  <div class="sp-card-head">
    <h3>{title}</h3>
    <p>{description}</p>
  </div>

  <label class="sp-switch">
    <input
      type="checkbox"
      checked={copyImageOnSaveAs}
      onchange={(event) => onCopyImageChange((event.currentTarget as HTMLInputElement).checked)}
    />
    <span class="sp-switch-track" aria-hidden="true"></span>
    <span>{copyImageLabel}</span>
  </label>
  <small class="sp-hint sp-switch-hint">{copyImageHint}</small>

  <label class="sp-switch">
    <input
      type="checkbox"
      checked={copyScriptOnSaveAs}
      onchange={(event) => onCopyScriptChange((event.currentTarget as HTMLInputElement).checked)}
    />
    <span class="sp-switch-track" aria-hidden="true"></span>
    <span>{copyScriptLabel}</span>
  </label>
  <small class="sp-hint sp-switch-hint">{copyScriptHint}</small>
</div>

<style>
  .sp-card {
    background: color-mix(in srgb, var(--bg-surface) 92%, transparent);
    border: 1px solid var(--border-color);
    border-radius: var(--radius-card);
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .sp-card-head {
    min-width: 0;
  }
  .sp-card-head h3 {
    margin: 0;
    font-size: var(--text-base);
    font-weight: 700;
    color: var(--text-primary);
  }
  .sp-card-head p {
    margin: 2px 0 0;
    font-size: var(--text-xs);
    color: var(--text-secondary);
    line-height: 1.4;
  }
  .sp-switch {
    display: flex;
    align-items: center;
    align-self: flex-start;
    gap: 8px;
    cursor: pointer;
    user-select: none;
  }
  .sp-switch input {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
  .sp-switch-track {
    width: 32px;
    height: 18px;
    flex: 0 0 auto;
    border-radius: var(--control-radius-pill);
    background: var(--bg-surface-active);
    box-shadow: inset 0 0 0 1px var(--border-color);
    transition: background 0.15s, box-shadow 0.15s;
  }
  .sp-switch-track::after {
    content: '';
    display: block;
    width: 14px;
    height: 14px;
    margin: 2px;
    border-radius: 50%;
    background: var(--text-disabled);
    transition: transform 0.15s, background 0.15s;
  }
  .sp-switch input:checked + .sp-switch-track {
    background: var(--accent-primary);
    box-shadow: none;
  }
  .sp-switch input:checked + .sp-switch-track::after {
    transform: translateX(14px);
    background: var(--text-on-accent);
  }
  .sp-switch input:focus-visible + .sp-switch-track {
    outline: 2px solid color-mix(in srgb, var(--accent-primary) 52%, transparent);
    outline-offset: 2px;
  }
  .sp-switch > span:last-child {
    font-size: var(--text-sm);
    font-weight: 500;
    color: var(--text-primary);
  }
  .sp-hint {
    font-size: var(--text-2xs);
    color: var(--text-secondary);
    line-height: 1.4;
  }
  .sp-switch-hint {
    margin-top: -4px;
  }
</style>
