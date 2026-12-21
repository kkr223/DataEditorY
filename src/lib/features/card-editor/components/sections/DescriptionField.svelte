<script lang="ts">
  let {
    label,
    desc = $bindable(''),
    layout = 'desktop',
  }: {
    label: string;
    desc: string;
    layout?: 'desktop' | 'single';
  } = $props();
</script>

<div class="fg" class:flex-1-min={layout === 'desktop'} class:single-desc={layout === 'single'}>
  <label for="edit-desc">{label}</label>
  <textarea
    id="edit-desc"
    bind:value={desc}
    rows={layout === 'single' ? 8 : undefined}
  ></textarea>
</div>

<style>
  .fg {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 0.2rem;
  }

  .flex-1-min {
    flex: 1;
    min-height: 0;
    gap: 2px;
  }

  label {
    font-size: var(--text-sm);
    color: var(--text-secondary);
    font-weight: 600;
  }

  textarea {
    width: 100%;
    background: var(--bg-base);
    color: var(--text-primary);
    border: 1px solid var(--border-color);
    border-radius: var(--control-radius);
    padding: 6px;
    font-size: var(--text-base);
    transition: border-color 0.15s;
  }

  .flex-1-min textarea {
    flex: 1;
    min-height: 6rem;
    resize: none;
  }

  .single-desc textarea {
    min-height: 11rem;
    resize: vertical;
    line-height: 1.5;
  }

  textarea:focus {
    border-color: var(--accent-primary);
    box-shadow: var(--focus-ring);
    outline: none;
  }
</style>
