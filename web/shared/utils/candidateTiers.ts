/**
 * Candidate value tiers for the Actionable queue (Dave's ruling, 2027-01-01).
 *
 * Dave approves past-dated events when they are recurring / serial or at a
 * venue he tracks, and rejects pure one-offs. The Actionable queue therefore
 * sorts: Series first, Tracked venue next, One-offs last — with a badge on
 * each row naming the tier and the signal that put it there. Nothing is
 * hidden; this is ordering only. Within a tier the AC-3 order stands
 * (start_date asc nulls last, priority, discovered_at desc).
 *
 * Series signals (any one is enough), checked in this order:
 *  S1 the candidate already links to a published event (duplicate_event_id)
 *  S2 its normalized title equals a published event's normalized title
 *     (another instance of the same event)
 *  S3 its title carries a recurrence marker (ordinal weekday, "every …",
 *     weekly / monthly / annual wording)
 *  S4 same host_org AND same venue as a published event (same presenter at
 *     the same place, different title/date — series behaviour)
 *
 * Tracked-venue signal:
 *  T1 the candidate's location contains a Places (locations) record's name
 *     as a whole phrase, or its host_org equals one. Single-word place
 *     names never match (town names are place records too and would make
 *     everything "tracked").
 */

export type CandidateTier = 0 | 1 | 2

export interface CandidateTierInfo {
  tier: CandidateTier
  label: 'Series' | 'Tracked venue' | 'One-off'
  /** The concrete signal that decided the tier, for the row tooltip. */
  reason: string
}

export interface PublishedEventSignal {
  name: string
  location?: string | null
  host_org?: string | null
}

export interface SignalIndex {
  byTitle: Map<string, string>
  byHostVenue: Map<string, string>
  venueNames: { norm: string; name: string }[]
}

/** Same normalization family as the Places search: lowercase, apostrophes
 *  dropped, hyphens/periods/slashes become spaces, & becomes "and". */
export function normalizeKey(value: string | null | undefined): string {
  if (!value) return ''
  return value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[-./]/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The venue part of a location string: text before the first comma. */
export function venueKey(location: string | null | undefined): string {
  if (!location) return ''
  return normalizeKey(location.split(',')[0])
}

const WEEKDAY = '(monday|tuesday|wednesday|thursday|friday|saturday|sunday)'
const RECURRENCE_PATTERNS: RegExp[] = [
  new RegExp(`\\b(first|second|third|fourth|last|1st|2nd|3rd|4th)\\s+${WEEKDAY}\\b`),
  new RegExp(`\\bevery\\s+(${WEEKDAY}|week|month|year)\\b`),
  /\b(weekly|monthly|annual|annually|biennial)\b/,
]

export function titleHasRecurrenceMarker(title: string): boolean {
  const norm = normalizeKey(title)
  return RECURRENCE_PATTERNS.some((re) => re.test(norm))
}

export function buildSignalIndex(
  publishedEvents: PublishedEventSignal[],
  locationNames: string[]
): SignalIndex {
  const byTitle = new Map<string, string>()
  const byHostVenue = new Map<string, string>()
  for (const ev of publishedEvents) {
    const titleKey = normalizeKey(ev.name)
    if (titleKey && !byTitle.has(titleKey)) byTitle.set(titleKey, ev.name)
    const host = normalizeKey(ev.host_org)
    const venue = venueKey(ev.location)
    if (host.length >= 4 && venue.length >= 5) {
      const key = `${host}|${venue}`
      if (!byHostVenue.has(key)) byHostVenue.set(key, ev.name)
    }
  }
  const venueNames: { norm: string; name: string }[] = []
  const seen = new Set<string>()
  for (const name of locationNames) {
    const norm = normalizeKey(name)
    // Multi-word names only, long enough to be a venue rather than a town.
    if (!norm || !norm.includes(' ') || norm.length < 6) continue
    if (seen.has(norm)) continue
    seen.add(norm)
    venueNames.push({ norm, name })
  }
  // Longest first so the most specific venue wins the reason string.
  venueNames.sort((a, b) => b.norm.length - a.norm.length)
  return { byTitle, byHostVenue, venueNames }
}

interface TierCandidate {
  title: string
  host_org?: string | null
  location?: string | null
  duplicate_event_id?: string | null
  duplicate_event_name?: string | null
}

export function classifyCandidate(c: TierCandidate, index: SignalIndex): CandidateTierInfo {
  // S1 — intake already matched this candidate to a published event.
  if (c.duplicate_event_id) {
    return {
      tier: 0,
      label: 'Series',
      reason: `Matches published event${c.duplicate_event_name ? ` “${c.duplicate_event_name}”` : ''}`,
    }
  }
  // S2 — same normalized title as a published event (another instance).
  const titleKey = normalizeKey(c.title)
  const prior = titleKey ? index.byTitle.get(titleKey) : undefined
  if (prior) {
    return { tier: 0, label: 'Series', reason: `Published before as “${prior}”` }
  }
  // S3 — the title itself declares recurrence.
  if (titleHasRecurrenceMarker(c.title)) {
    return { tier: 0, label: 'Series', reason: 'Title signals a recurring event' }
  }
  // S4 — same presenter at the same venue as a published event.
  const host = normalizeKey(c.host_org)
  const venue = venueKey(c.location)
  if (host.length >= 4 && venue.length >= 5) {
    const sibling = index.byHostVenue.get(`${host}|${venue}`)
    if (sibling) {
      return {
        tier: 0,
        label: 'Series',
        reason: `Same host and venue as published “${sibling}”`,
      }
    }
  }
  // T1 — venue is a tracked Places record.
  const locNorm = normalizeKey(c.location)
  const hostNorm = normalizeKey(c.host_org)
  for (const v of index.venueNames) {
    if ((locNorm && ` ${locNorm} `.includes(` ${v.norm} `)) || (hostNorm && hostNorm === v.norm)) {
      return { tier: 1, label: 'Tracked venue', reason: `Venue tracked in Places: ${v.name}` }
    }
  }
  return { tier: 2, label: 'One-off', reason: 'No published match and no tracked venue' }
}

/** Stable tier sort: tier asc, existing order preserved within a tier. */
export function sortByTier<T>(rows: T[], tierOf: (row: T) => CandidateTier): T[] {
  return rows
    .map((row, i) => ({ row, i, tier: tierOf(row) }))
    .sort((a, b) => a.tier - b.tier || a.i - b.i)
    .map((x) => x.row)
}
