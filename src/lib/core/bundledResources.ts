/**
 * Bundled app resources under `static/resources`. Hosted and desktop builds
 * serve them over HTTP; the standalone build swaps this module for an inlined
 * implementation (see `bundledResources.standalone.ts`).
 */
function resourceBase() {
  const base = import.meta.env?.BASE_URL ?? '/';
  return base.endsWith('/') ? base : `${base}/`;
}

export function bundledResourceUrl(path: string) {
  return `${resourceBase()}resources/${path.replace(/^[/\\]+/, '')}`;
}

export async function fetchBundledText(path: string) {
  const response = await fetch(bundledResourceUrl(path));
  if (!response.ok) throw new Error(`Failed to load resource ${path}: ${response.status}`);
  return response.text();
}
