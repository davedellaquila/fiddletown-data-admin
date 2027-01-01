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

**Status (2027-01-01):** Actions variables are set (all six, verified against project `111929275474`). Activation waits on two Dave steps: (1) the GCP commands creating the pool / provider / deployer SA / bindings (prepared by Events Buddy; the SA email must read `@fiddletown-events.iam.gserviceaccount.com` before anything is bound — the buddy-server wrong-project lesson), and (2) landing the workflow file itself — pushes of `.github/workflows/*` from the buddies' GitHub token are refused without the `workflow` scope (proven 2027-01-01), so Dave either runs `gh auth refresh -h github.com -s workflow` once on his Mac (then a buddy pushes) or pastes `docs/deploy-hosting-workflow.yml` into `.github/workflows/deploy-hosting.yml` via the GitHub web UI. Until both land, publish manually per the sequence above.

---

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
