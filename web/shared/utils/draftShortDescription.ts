/**
 * Draft a short description from a candidate's long description
 * (Dave's request, 2027-01-01: "generate a short description from the
 * long description").
 *
 * Extractive, not generative: the draft is built ONLY from the long
 * text's own words — its leading sentences, in order — so it cannot
 * invent a date, a price, or any other fact. Before condensing, the
 * raw-scrape residue comes off: the "Source listing:" tail, HTML tags,
 * entities, and bare URLs. The result fills the Short description field
 * as a draft Dave reviews and edits; nothing saves from here.
 *
 * Returns null when there is nothing usable to draft from.
 */
export function draftShortDescription(
  longText: string | null | undefined,
  maxLen = 260
): string | null {
  if (!longText) return null;
  let text = longText;

  // Cut the scrape tail: everything from "Source listing:" onward is
  // provenance, not prose.
  const cut = text.search(/\n?\s*Source listing:/i);
  if (cut !== -1) text = text.slice(0, cut);

  text = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&rsquo;|&lsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&hellip;/gi, '…')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    // A removed URL can strand the preposition that introduced it
    // ("Tickets at <url> and going fast" → "Tickets and going fast").
    .replace(/\bat\s+(and|or|but)\b/gi, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;

  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!sentences.length) return null;

  let out = '';
  for (const s of sentences) {
    const candidate = out ? `${out} ${s}` : s;
    if (candidate.length > maxLen) break;
    out = candidate;
  }
  if (!out) {
    // The first sentence alone exceeds the budget: truncate at a word
    // boundary and mark the cut.
    const first = sentences[0];
    const sliced = first.slice(0, maxLen);
    const lastSpace = sliced.lastIndexOf(' ');
    out = (lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).trim() + '…';
  }
  return out || null;
}
