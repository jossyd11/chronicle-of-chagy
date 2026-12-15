/**
 * UTM labels for links (marketing playbook task 2). A label says where a link was shared from
 * (`utm_source`), how (`utm_medium`) and for what (`utm_campaign`). The game only writes them
 * into links a player chooses to share; it never reads them, stores them or sends them anywhere.
 * Pure: no DOM, never throws.
 */

export interface UtmTags {
  source: string;
  medium: string;
  campaign: string;
  /** Optional: tells two links in one post apart. */
  content?: string;
}

/** The query parameters this module owns. */
export const UTM_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'] as const;

/** Where a shared Daily Challenge link came from, and for which campaign. */
export const DAILY_SHARE_UTM = { source: 'player_share', campaign: 'daily_challenge' } as const;

/** How a player shared: through the phone's share sheet, or by copying the link. */
export type ShareMedium = 'share_sheet' | 'copied_link';

const MAX_LEN = 40;

/** A label value: lower case letters, digits, `_` and `-` only, at most 40 characters. Empty when nothing is left. */
export function cleanUtmValue(v: unknown): string {
  if (typeof v !== 'string') return '';
  return v.toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, MAX_LEN);
}

/**
 * `url` with the UTM labels set (replacing any it already had). Values are cleaned; a label
 * that is empty after cleaning is left out. Returns the input unchanged if it is not a valid
 * absolute URL.
 */
export function tagLink(url: string, tags: UtmTags): string {
  try {
    const u = new URL(url);
    const values: Record<(typeof UTM_PARAMS)[number], string> = {
      utm_source: cleanUtmValue(tags.source),
      utm_medium: cleanUtmValue(tags.medium),
      utm_campaign: cleanUtmValue(tags.campaign),
      utm_content: cleanUtmValue(tags.content),
    };
    for (const k of UTM_PARAMS) {
      u.searchParams.delete(k);
      if (values[k]) u.searchParams.set(k, values[k]);
    }
    return u.toString();
  } catch {
    return url;
  }
}

/** A query string such as `location.search` without the UTM labels. Empty or `?...` as before. */
export function withoutUtm(search: string): string {
  const q = new URLSearchParams(search);
  for (const k of UTM_PARAMS) q.delete(k);
  const s = q.toString();
  return s ? `?${s}` : '';
}
