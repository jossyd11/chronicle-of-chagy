/**
 * Page flags read once. `?safe` turns off every optional rendering system (cascaded shadows, the
 * sky environment, terrain detail textures, cloud shadows) so a device that struggles, or a bug
 * report, can be tried on the plainest path. Each optional system also has its own tier gate
 * and fallback; `?safe` is the one switch over all of them (master plan rule 3).
 */
const params = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);

export const SAFE_MODE = params.has('safe');

/** `?nofarcull`: the far shadow cascade draws everything again (A/B comparison and a fallback; docs/SHADOWS.md). */
export const FAR_CULL_OFF = params.has('nofarcull');
