# Events and Places — How They Connect

The canonical description of how event records and place records relate across the SSA Admin, the events app, and the two Places sites (Gold Country and Lenwood). This document is the source of truth for the connection model; the public Space Dave reads is built from it verbatim.

---

## 1. There is no stored link

An event record carries **no place ID and no place slug**. Its venue is the free-text `location` string on the event itself (562 of 570 published events have one). Nothing in the events collection points at the locations collection, and nothing in a location record points back.

At publish time, the approve-and-publish function copies the candidate's `location` string **verbatim** into the new event record. The publish gates check only that a location is *present* — title, start date, location, short description, and a website/source URL must be non-empty. There is **no lookup** against the locations collection, **no location stub is created**, and **no warning** is shown when the venue matches no place record. A venue that exists only as text on events stays that way until someone creates the place record through the Places workflow.

*Contrast:* Experience Registry listings **do** store a `place_id` (the place's slug). Events are the free-text side of the system; the Registry is the linked side.

---

## 2. What readers see

In the events app, an event's venue shows as **plain text**. The detail page adds an "Open in Maps" link built from that text (a maps search on the string) — never a link to a Places page, whether or not a matching place record exists.

Linking runs the other direction: a Places detail page lists the events that belong to that place, found by matching (next section). An event never links to a place; a place page gathers its events.

---

## 3. Events on a Places detail page

Each Places detail page runs a client-side matcher (`applyEvents`) against the **widget events feed** — the published-events projection. Only published events are in the feed, so drafts and deleted events never appear.

**Eligibility (dates):**

- The matcher receives the whole feed — there is no upcoming-only pre-filter. Each match is classed by its `start_date` against the reader's local today: **today or later is upcoming; earlier is past.**
- A multi-day event crosses to the past side once its **start date** passes, even if it is still running. (The events app treats multi-day events differently — see §4.)

**Match rules.** Strings are normalized first: lowercase, `&` → "and", every run of non-alphanumeric characters → one space, trimmed. An event belongs to the place when any of these holds:

1. The event's `host_org` exactly equals the place name.
2. The event's `location` exactly equals the place name.
3. The place name (two or more words) appears in the location as a **whole phrase**.
4. The location text (8+ characters, 2+ words) is a **prefix** of the place name.
5. A single-word place name that is also a town name (in the data: the word appears as some record's city) appears as a whole word in the location **not followed by a street suffix** (so a street address containing the town's name does not match).

There is no bare substring matching beyond these rules.

A place record may also carry **aliases** — other names the venue is actually billed as in event listings (for example, "Kennedy Gold Mine" for the Kennedy Mine record). Aliases are tested under rules 1–4 by the same code path as the place name itself; the town-name rule (5) applies to the place name only. Seeded aliases at launch: Kennedy Mine ← "Kennedy Gold Mine"; Acorn Ridge Casino — Stonecreek Kitchen ← "Acorn Ridge Casino"; Chew Kee Store ← "Chew Kee Museum"; D'Agostini Family Wines ← "D'Agostini Wines"; Iron Hub Winery ← "Iron Hub"; The Lube Room Saloon ← "Lube Room Saloon"; Rancho Victoria Vineyard ← "Rancho Victoria"; Volcano Union Inn + Pub ← "Volcano Union Inn"; Feist Wines ← "Feist Wines at the Drytown Social Club" / "Drytown Social Club" / "Dry Town Social Club".

**Presentation:** upcoming matches list in feed order — `start_date` ascending — with no cap. Past events are available on demand: when a place has past matches, a collapsed **"Past events (N)"** expander sits under the upcoming list — closed on every page load, with no persistence — and opening it lists the past events **most recent first**, in the same row shape with the same events-site links, no cap. A place with past events but nothing upcoming shows the section (headed "Events here") with only that expander; a place with neither keeps the section hidden entirely. Aliases feed both the upcoming and past buckets identically.

The matcher is byte-identical on both Places sites. The Gold Country site matches against the full collection; the Lenwood site first narrows its places to its own scope (Santa Clara, Santa Cruz, and San Mateo counties), then runs the identical matcher.

---

## 4. Date views in the events app

The events app opens on **Upcoming**. It also offers **Past events** and **All dates** views, plus 7-day and 30-day windows.

- A past-dated publish lands in **Past events** (newest first) and in **All dates**. Publishing has no date gate — a past event publishes exactly like a future one.
- Searching from Upcoming does **not** surface past events; the search composes with the active date view, so a past event is found from Past events or All dates.
- A multi-day event counts as upcoming until its **end date** passes. (On a Places detail page the same event moves to the collapsed Past events list when its start date passes — §3. The two surfaces deliberately differ: the app answers "what can I still go to," the place page answers "what's coming up here, and what happened here before.")

---

## 5. The Candidates queue sort

The SSA Admin Candidates **Actionable** view (statuses `new` + `needs_review`) sorts candidates into three tiers, because a past-dated candidate is worth approving when it is recurring, serial, or at a tracked venue — and a pure one-off is not. The order is **Series**, then **Tracked venue**, then **One-off**. Within a tier, the standing queue order stands (start date ascending, nulls last; then priority; then newest discovered). Nothing is hidden — the sort only reorders. Every Actionable row carries a badge naming its tier, and hovering the badge names the signal that decided it. The other tabs (Approved, Rejected, Duplicates, All) keep the plain queue order.

**Series** — any one of:

- The candidate already links to a published event (the intake's duplicate match, `duplicate_event_id`).
- The candidate's title matches a published event's title, compared normalized.
- The title declares recurrence (an ordinal weekday such as "Second Saturday", "every …", or weekly / monthly / annual wording).
- The candidate shares the same host **and** the same venue as a published event (same presenter at the same place, new title or date).

**Tracked venue** — the candidate's location contains a Places record's multi-word name as a whole phrase, or the candidate's host equals one. Single-word place names never count: towns are place records too, so matching "Jackson" would mark nearly everything tracked.

**One-off** — neither of the above.

Matching normalization for the sort: lowercase, apostrophes dropped, hyphens / periods / slashes → spaces, `&` → "and", other punctuation → spaces, whitespace collapsed.

---

## 6. Unmatched venues and the monthly report

A published event whose venue matches no place record is **unmatched**. Nothing flags it at publish time; the monthly report is how the gap gets worked.

**Baseline (January 1, 2027):** 563 published events in the widget feed — 252 at tracked venues, 311 unmatched. Across all dates the unmatched split is 77 genuinely missing venues, 14 name variants (the venue is a known place under a different name — e.g., events saying "Kennedy Gold Mine" against the "Kennedy Mine" record), and 47 area locations that are not venues (fairgrounds, downtown/main-street strings, bare town names, county-wide events).

**The monthly report** (cron `unmatched-venue-report-monthly`, the 2nd of the month, ~10 AM PT): Events Buddy regenerates the comparison and sends Places Buddy the **working list — upcoming events only** — whenever it changed since the previous report, and sends Dave the headline numbers. An unchanged month sends nothing. Places Buddy works the list like a candidate queue: new place records from verified sources only, variant matching fixes on the events side, and venues whose addresses cannot be verified are escalated to Dave.

**First baseline working list (upcoming, genuinely missing):** Feist Wines (no place record exists), Fiddletown Community Center (record creation blocked on a verified street address — its PO Box is not one), Fraser Family Vineyards, Baked in Amador.

---

## 7. Open design question

Whether events should store a `place_id` at publish time, the way Registry listings do, is **an open question, not a decision**. It is flagged for the Unified Object Table design decisions (the object-link attribute kind): a stored link would make place pages and venue reporting exact instead of string-matched, at the cost of a publish-time resolution step and a home for venues that are not places. Until Dave decides, the free-text model in §1 stands.
