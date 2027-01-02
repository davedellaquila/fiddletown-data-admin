# Agent Onboarding

Brief intro for any agent joining **SSA Admin** (web React + iOS Swift, shared Supabase backend).

---

## What this project is

An admin app for managing locations, events, and routes for Sports Car Adventures / Fiddletown. TypeScript types are the source of truth; Swift models and utilities must stay in sync. **Active priority:** Event Triage M1 — build shipped; **QA verification pending** (approve-as-draft, draft-only guard).

---

## Read these first (every session)

1. **[TEAM_WORKSPACE.md](./TEAM_WORKSPACE.md)** — Active Work, Agent assignments, Team Log
2. **Active feature spec** — linked from Team Workspace (currently [event-candidate-review.md](./features/event-candidate-review.md))
3. **Your role section** below

Also useful: [`.cursorrules`](../.cursorrules), [`.cursor/patterns.md`](../.cursor/patterns.md), [DEVELOPMENT_WORKFLOW.md](./DEVELOPMENT_WORKFLOW.md)

---

## Roles & what you own

| Role | You own | You update |
|------|---------|------------|
| **PM** | Scope, priorities, acceptance criteria, all project docs | `TEAM_WORKSPACE`, `DECISIONS`, `docs/README`, feature specs §1–3 |
| **UX** | Flows, layout, interaction, accessibility, Pencil mockups | Feature spec **§4**; design assets in `docs/design/` |
| **Dev** | Implementation, types, API, migrations, cross-platform sync | Feature spec **§5**; code in `web/` and `ios/` |
| **QA** *(optional)* | Independent verification before ship | Feature spec **§8**; AC checkboxes in §3 |

**QA default:** Dev verifies functional ACs; UX verifies design ACs; **PM signs off** before `Done`. Use a dedicated QA session only for high-risk milestones (e.g. Event Triage approve-as-draft).

---

## Session start

1. Open `docs/TEAM_WORKSPACE.md` → read **Active Work** and **Agent assignments**
2. Scan **Team Log** (newest first) for messages to your role
3. Open the active feature spec; work only in **your section** unless assigned otherwise
4. Do not start new features or expand scope without PM alignment

---

## First-run setup (fresh machine or fresh project)

Two project-level gaps only surface on a first run — both bit on 2027-01-01, so both are setup steps now, not discoveries:

1. **`web/.env.local` must exist before building.** It carries all six `VITE_FIREBASE_*` variables and is gitignored, so `git pull` never brings it. Without it the build bakes the config in as undefined and the deployed admin dies at module load (`auth/invalid-api-key`). Guards since 8624bef: `npm run build` stops at `scripts/check-env.mjs` naming the missing variables, and the app renders a "Configuration missing" page instead of a blank one if a config-less build ships anyway.
2. **All six `.env.local` values must come from THIS project's web app — especially the API key.** The Jan 1, 2027 `auth/unauthorized-continue-uri` failure was a mixed config: five values were fiddletown-events', but the API key belonged to a different project (buddy-server-40a5a). Auth calls follow the API key's project, so the magic-link send landed on buddy-server, whose authorized domains don't include this app's origin — while Firestore (which follows `projectId`) worked fine, masking the mix. `check-env.mjs` verifies presence, not provenance, so it cannot catch this. When copying from the Firebase Console, select project **fiddletown-events** first, then Project settings → the web app whose appId matches `VITE_FIREBASE_APP_ID`. Diagnostic that settles it: `GET https://www.googleapis.com/identitytoolkit/v3/relyingparty/getProjectConfig?key=<API_KEY>` returns the key's own projectId and authorizedDomains.
3. **Every serving domain must be on the Firebase Authentication authorized-domains list.** Magic-link sign-in sends with a continue URL of `<origin>/auth/callback` (`web/src/lib/firebaseAuth.ts` — the origin is taken from the page at runtime; nothing is hardcoded), and Firebase rejects the send with `auth/unauthorized-continue-uri` until that origin's domain is allowlisted *on the project the API key belongs to*. Firebase Console → **Authentication → Settings → Authorized domains**. The Firebase defaults (localhost, `fiddletown-events.firebaseapp.com`, `fiddletown-events.web.app`) are present from project creation. **Watch the twin:** a stale Vercel copy of this admin also lives at `ssa-admin-puce.vercel.app` (see docs/EVENTS_PUBLISHING.md) — it is not allowlisted and does not receive Firebase Hosting deploys, so it drifts behind (it predates the 8624bef config guards); it was an early suspect for the Jan 1 error but was NOT the cause (Dave's failing tab was on web.app). Sign in on `fiddletown-events.web.app`; allowlist the Vercel domain only if the twin is deliberately kept.

4. **Deploy the Firestore indexes before first sign-in.** The Candidates section queries `eventSources` with `where('active') + orderBy('name')`, which needs the composite index declared in `firestore.indexes.json` (eventSources: active Asc, name Asc, __name__ Asc, Collection scope). A fresh project without it shows a red "The query requires an index" warning and an empty Candidates queue. It now deploys with the project: `firebase deploy --only firestore:indexes`. (On Jan 1, 2027 the index was first created by hand from the console link in the warning — Index ID CICAgJj7z4EK — and backfilled into `firestore.indexes.json` the same day so the next fresh environment skips the rediscovery.)

Deploy sequence (from the PM's Firebase-authed machine — never the agent VM): `git pull` → `cd web && npm run build` → `firebase deploy --only hosting --project fiddletown-events` from the repo root. The admin lives only at https://fiddletown-events.web.app/admin — fiddletowngazette.com is GitHub Pages and 404s there. **After a redeploy, hard-reload the admin tab (Cmd+Shift+R) before judging the result** — hosting serves the JS assets with max-age=3600, so a long-open tab can keep running the cached old bundle for up to an hour after the fix lands (Jan 1, 2027: the corrected deploy was live and hash-verified while Dave's tab still errored on the stale build; the hard reload cleared it and magic-link sign-in worked).

## Publishing: the keyless deploy (GitHub Actions + Workload Identity Federation)

**Publishing is an approved step — never automatic.** A GitHub Actions workflow (`.github/workflows/deploy-hosting.yml`) runs **on manual dispatch only**: pushing to `main` stages the code and publishes nothing. When a change is built, committed, and QA-gated, Astro asks Dave in the main chat whether to publish; on his yes, Astro triggers the workflow run and reports the result. Dave can always run the manual sequence above himself instead — that option is unchanged. A dispatch run writes `web/.env.local` from the six `VITE_FIREBASE_*` **Actions variables**, runs `npm ci && npm run build` in `web/`, authenticates to Google Cloud **keylessly** via Workload Identity Federation, and runs `firebase deploy --only hosting --project fiddletown-events`. No keys exist anywhere: the workflow impersonates `github-deployer@fiddletown-events.iam.gserviceaccount.com` (role: **Firebase Hosting Admin only**), bound by provider attribute condition to this repository alone. GCP side: pool `github-pool`, provider `github-provider` (OIDC, `token.actions.githubusercontent.com`) in project `fiddletown-events` (number `111929275474`). The canonical workflow file is kept at `docs/deploy-hosting-workflow.yml` (see the status note for why).

**Hosting only.** The keyless workflow deploys **hosting**; it does not deploy Cloud Functions or Firestore rules/indexes. A change that adds or alters a function (e.g. `suggestEventImages`, added 2027-01-01 for the candidate panel's image sourcing) needs a one-time `firebase deploy --only functions` from Dave's Firebase-authed machine after the code lands on `main`; until then the panel feature that calls it degrades gracefully (the dialog reports the reader unavailable and the Places-photo source still works).

**Status (2027-01-01): LIVE.** Actions variables are set (all six, verified against project `111929275474`). Dave completed the GCP side (pool `github-pool`, provider `github-provider`, SA `github-deployer@fiddletown-events.iam.gserviceaccount.com` with Hosting Admin only, principalSet binding — verified from the project IAM policy), then approved the VM's own `gh auth refresh -s workflow` device flow (a Mac-side refresh does not carry to the VM's separate login — the scope must live on the token that pushes), and the workflow landed at `.github/workflows/deploy-hosting.yml` (commit `a7ee2cf`, dispatch-only). **First dispatch run: success** — run 53207420258, 1m32s, every step green including the keyless WIF auth — on Dave's "publish"; the served admin was verified by bundle inspection (entry `admin-D8fn7vh5.js`, App chunk `App-De__Ld91.js`, config for project 111929275474, tier-sort / legend / "Publishing…" strings present). From here on: Astro asks Dave, and on his yes a buddy triggers the run and verifies the served build the same way. The manual sequence above remains Dave's own option at any time.

---

## Version detection (the admin's self-update check)

Added 2027-01-01 at Dave's request — the fleet's database pages have always done this; the admin lacked it, which is why that morning's redeploy looked broken from a cached tab (hosting serves the JS assets with `max-age=3600`).

- `web/vite.config.ts` stamps every build with a UTC stamp (`YYYYMMDDHHmm`), baked into the bundle as `__BUILD_STAMP__` and into the served HTML as `<meta name="build-stamp">`.
- `web/src/features/UpdateBanner.tsx` fetches the page's own URL with `cache: 'no-store'` — on mount, on window focus, when the tab becomes visible, and every 5 minutes — and compares the served stamp with the running one. A newer served stamp shows a bottom pill: **"A new version is available" + a Reload button** (plus a dismiss ✕ for that build). It **never reloads on its own** — Dave may be mid-edit; the banner waits. A per-session guard (`sessionStorage` `ssaAdmin.reloadedFor`) keeps CDN lag from nagging after a reload.
- The running build's stamp shows quietly in the sidebar, under the Sign out button ("Build 202701011430"), so "which build am I on?" is always answerable at a glance.

## Candidate URL fields (Dave's split, 2027-01-01)

Candidates and events carry two distinct URL fields — do not conflate them:

- **`website_url`** — the reader-facing link (the event's or host's own page). It is the only URL written to a published event's public link field, and publish requires it.
- **`source_url`** — provenance: where the candidate was found. Admin-facing only; it never publishes (the public feed projection excludes source fields entirely). The approve-flow duplicate check still tests it, so an already-published listing is caught even when it only appears as a source.

Intake routes write **Source URL on arrival** (the Gmail intake leaves Website URL empty for triage to decide). The external candidate monitor's runner is outside this repo and cannot be changed from here — its candidates may land without a Source URL; the panel's editable Source URL field covers manual completion.

## Session end (if you changed anything)

1. Add a **Team Log** row: `Date | Role | Topic | Message | Action needed`
2. Update your section of the feature spec
3. Tag `Decision:` in Team Log if you made a scope/architecture choice → PM records in `DECISIONS.md`
4. Set **Action needed** to whoever you unblocked (`PM`, `UX`, `Dev`, or `None`)

---

## Rules everyone follows

- **Simple solutions** — minimal diff, match existing patterns
- **No mock data in dev/prod** — tests only
- **Shared logic** — document in `SHARED_LOGIC.md` before implementing; TypeScript first, then Swift
- **Don't restructure docs** (except PM) — use Team Log to hand findings to PM
- **Parked work** — Ad Management, iPad parity, etc. live in `future-enhancements/`; don't implement until PM promotes them
- **Commits** — only when the user asks

---

## Handoff chain

```
PM (requirements) → UX (§4 design) → Dev (§5 build) → Dev/UX verify → PM sign-off → Done
```

---

## Paste this to start a new agent session

```
You are joining the SSA Admin project. Read docs/AGENT_ONBOARDING.md and docs/TEAM_WORKSPACE.md
(Active Work + Agent assignments) before doing anything. Work within your role's responsibilities.
Log updates in Team Log when you finish.
```

Replace the opening line with your role, e.g. *"You are the Dev agent…"* or *"You are the UX agent…"*.
