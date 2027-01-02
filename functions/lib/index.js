"use strict";
/**
 * Cloud Functions for SSA Admin (Fiddletown Events).
 *
 * TypeScript ports of the Supabase plpgsql RPCs:
 *   - approve_event_candidate_as_draft      (migrations/004)
 *   - approve_event_candidate_and_publish   (migrations/006, 010)
 *   - link_event_keywords                   (migrations/006)
 *   - normalize_event_url / events_share_schedule (migrations/009)
 *
 * Plus rebuildWidgetJson: on any event write, regenerates the public
 * widget/events.json data file in Firebase Storage (replaces the widget's
 * direct Supabase REST queries).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.suggestEventImages = exports.rebuildWidgetJson = exports.approveCandidateAndPublish = exports.approveCandidateAsDraft = void 0;
exports.approveCandidateAsDraftCore = approveCandidateAsDraftCore;
exports.approveCandidateAndPublishCore = approveCandidateAndPublishCore;
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const storage_1 = require("firebase-admin/storage");
const https_1 = require("firebase-functions/v2/https");
const firestore_2 = require("firebase-functions/v2/firestore");
const crypto_1 = require("crypto");
const logic_1 = require("./logic");
(0, app_1.initializeApp)();
const db = (0, firestore_1.getFirestore)();
const EVENTS_BUCKET = 'fiddletown-events-files';
const REGION = 'us-west1';
/** Unique slug inside a transaction: base-slug, then base-slug-2, -3, ... */
async function uniqueSlug(tx, title, startDate) {
    const base = (0, logic_1.baseSlugFor)(title, startDate);
    let candidate = base;
    let suffix = 1;
    // All reads happen before any writes in the caller's transaction.
    for (;;) {
        const snap = await tx.get(db.collection('events').where('slug', '==', candidate).limit(1));
        if (snap.empty)
            return candidate;
        suffix += 1;
        candidate = `${base}-${suffix}`;
    }
}
/**
 * Upsert keyword docs (doc ID = normalized name; set-with-merge is naturally
 * idempotent, replacing ON CONFLICT DO NOTHING). Callers set `keywordNames`
 * on the event doc explicitly. Must be called with all reads already done in
 * the transaction.
 */
function upsertKeywordDocs(tx, keywordNames) {
    const now = new Date().toISOString();
    for (const name of keywordNames) {
        tx.set(db.collection('keywords').doc(name), { name, createdAt: now }, { merge: true });
    }
}
function requireAuth(request) {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError('unauthenticated', 'Sign-in required.');
    }
    return request.auth.uid;
}
// ---------------------------------------------------------------------------
// approveCandidateAsDraft — port of migration 004
// ---------------------------------------------------------------------------
async function approveCandidateAsDraftCore(uid, candidateId) {
    const newEventId = await db.runTransaction(async (tx) => {
        const candRef = db.collection('eventCandidates').doc(candidateId);
        const candSnap = await tx.get(candRef);
        if (!candSnap.exists)
            throw new https_1.HttpsError('not-found', 'Candidate not found.');
        const c = candSnap.data();
        if (c.status !== 'new' && c.status !== 'needs_review') {
            throw new https_1.HttpsError('failed-precondition', `Candidate is not actionable (status: ${c.status}).`);
        }
        const slug = await uniqueSlug(tx, c.title ?? 'untitled', c.start_date ?? null);
        const now = new Date().toISOString();
        const eventRef = db.collection('events').doc((0, crypto_1.randomUUID)());
        tx.set(eventRef, {
            name: c.title,
            slug,
            host_org: c.host_org ?? null,
            start_date: c.start_date ?? null,
            end_date: c.end_date ?? null,
            start_time: c.start_time ?? null,
            end_time: c.end_time ?? null,
            location: c.location ?? null,
            short_description: c.short_description ?? null,
            description: c.description ?? null,
            website_url: c.website_url ?? null,
            website_url_normalized: (0, logic_1.normalizeEventUrl)(c.website_url),
            image_url: c.image_url ?? null,
            ocr_text: c.raw_text ?? null,
            status: 'draft',
            keywordNames: [],
            is_signature_event: false,
            sort_order: null,
            created_by: uid,
            created_at: now,
            updated_at: now,
            deleted_at: null,
        });
        tx.update(candRef, { status: 'approved', reviewed_at: now, updated_at: now });
        return eventRef.id;
    });
    return newEventId;
}
exports.approveCandidateAsDraft = (0, https_1.onCall)({ region: REGION }, async (request) => {
    const uid = requireAuth(request);
    const candidateId = String(request.data?.candidateId ?? '');
    if (!candidateId)
        throw new https_1.HttpsError('invalid-argument', 'candidateId is required.');
    return { eventId: await approveCandidateAsDraftCore(uid, candidateId) };
});
// ---------------------------------------------------------------------------
// approveCandidateAndPublish — port of migrations 006 + 010 (with 009 dedup)
// ---------------------------------------------------------------------------
async function approveCandidateAndPublishCore(uid, candidateId, keywordNames) {
    const eventId = await db.runTransaction(async (tx) => {
        const candRef = db.collection('eventCandidates').doc(candidateId);
        const candSnap = await tx.get(candRef);
        if (!candSnap.exists)
            throw new https_1.HttpsError('not-found', 'Candidate not found.');
        const c = candSnap.data();
        if (c.status !== 'new' && c.status !== 'needs_review' && c.status !== 'duplicate') {
            throw new https_1.HttpsError('failed-precondition', `Candidate is not actionable (status: ${c.status}).`);
        }
        if (!c.title?.trim())
            throw new https_1.HttpsError('failed-precondition', 'Title is required to publish.');
        if (!c.start_date)
            throw new https_1.HttpsError('failed-precondition', 'Start date is required to publish.');
        if (!c.location?.trim())
            throw new https_1.HttpsError('failed-precondition', 'Location is required to publish.');
        if (!c.short_description?.trim()) {
            throw new https_1.HttpsError('failed-precondition', 'Short description is required to publish.');
        }
        // The two URL fields (Dave's split, 2027-01-01): the published event
        // carries the candidate's Website URL only — the reader-facing link.
        // Source URL is provenance and never reaches the event's public
        // fields. (The draft flow already worked this way.)
        const resolvedUrl = c.website_url?.trim() ?? '';
        if (!resolvedUrl) {
            throw new https_1.HttpsError('failed-precondition', 'Website URL is required to publish.');
        }
        const normalizedUrl = (0, logic_1.normalizeEventUrl)(resolvedUrl);
        const now = new Date().toISOString();
        // Dedup: reuse the published event with the same link + schedule
        // (migration 009/010), checked against BOTH of the candidate's URLs
        // (website and source), because either may be the listing the event
        // was published from. The match pool comes from the stored
        // normalized link AND from a same-start-date scan compared in code —
        // script-entered events carry no website_url_normalized field, and
        // the stored-field query alone is blind to them (the 2027-01-01
        // Vino Noceto / Tropicali duplicates). Prefer the match with the
        // most keywords, then oldest.
        const linkTargets = [
            ...new Set([normalizedUrl, (0, logic_1.normalizeEventUrl)(c.source_url)].filter(Boolean)),
        ];
        const pool = new Map();
        for (const target of linkTargets) {
            const snap = await tx.get(db.collection('events')
                .where('status', '==', 'published')
                .where('website_url_normalized', '==', target));
            for (const doc of snap.docs)
                pool.set(doc.id, doc);
        }
        if (c.start_date) {
            const sameDay = await tx.get(db.collection('events')
                .where('status', '==', 'published')
                .where('start_date', '==', c.start_date));
            for (const doc of sameDay.docs) {
                if (pool.has(doc.id))
                    continue;
                const d = doc.data();
                const eventLinks = [
                    (0, logic_1.normalizeEventUrl)(d.website_url),
                    (0, logic_1.normalizeEventUrl)(d.source_url),
                ];
                if (eventLinks.some((l) => l && linkTargets.includes(l)))
                    pool.set(doc.id, doc);
            }
        }
        let best = null;
        for (const doc of pool.values()) {
            const d = doc.data();
            if (d.deleted_at)
                continue;
            if (!(0, logic_1.schedulesShare)(d, c))
                continue;
            if (!best) {
                best = doc;
                continue;
            }
            const bd = best.data();
            const kwCount = (d.keywordNames ?? []).length;
            const bestKwCount = (bd.keywordNames ?? []).length;
            if (kwCount > bestKwCount || (kwCount === bestKwCount && (d.created_at ?? '') < (bd.created_at ?? ''))) {
                best = doc;
            }
        }
        if (best) {
            // SQL link_event_keywords ADDS (ON CONFLICT DO NOTHING) — merge with the
            // event's existing keywords instead of overwriting.
            const existing = (best.data().keywordNames ?? []).map((k) => String(k).toLowerCase());
            const merged = [...existing];
            for (const k of keywordNames)
                if (!merged.includes(k))
                    merged.push(k);
            upsertKeywordDocs(tx, keywordNames);
            tx.update(best.ref, { keywordNames: merged, updated_at: now });
            tx.update(candRef, { status: 'published', reviewed_at: now, updated_at: now });
            return best.id;
        }
        const slug = await uniqueSlug(tx, c.title, c.start_date);
        const eventRef = db.collection('events').doc((0, crypto_1.randomUUID)());
        tx.set(eventRef, {
            name: c.title,
            slug,
            host_org: c.host_org ?? null,
            start_date: c.start_date,
            end_date: c.end_date ?? null,
            start_time: c.start_time ?? null,
            end_time: c.end_time ?? null,
            location: c.location,
            short_description: c.short_description,
            description: c.description ?? null,
            website_url: resolvedUrl,
            website_url_normalized: normalizedUrl,
            image_url: c.image_url ?? null,
            ocr_text: c.raw_text ?? null,
            status: 'published',
            keywordNames,
            is_signature_event: false,
            sort_order: null,
            created_by: uid,
            created_at: now,
            updated_at: now,
            deleted_at: null,
        });
        upsertKeywordDocs(tx, keywordNames);
        tx.update(candRef, { status: 'published', reviewed_at: now, updated_at: now });
        return eventRef.id;
    });
    return eventId;
}
exports.approveCandidateAndPublish = (0, https_1.onCall)({ region: REGION }, async (request) => {
    const uid = requireAuth(request);
    const candidateId = String(request.data?.candidateId ?? '');
    const keywordNames = (0, logic_1.normalizeKeywordNames)(request.data?.keywordNames);
    if (!candidateId)
        throw new https_1.HttpsError('invalid-argument', 'candidateId is required.');
    return { eventId: await approveCandidateAndPublishCore(uid, candidateId, keywordNames) };
});
// ---------------------------------------------------------------------------
// rebuildWidgetJson — regenerates the public widget data file on any event
// write. The Squarespace widget fetches this static JSON instead of calling
// Supabase/Firestore directly (keeps public reads at $0).
// ---------------------------------------------------------------------------
const WIDGET_FIELDS = [
    'id', 'name', 'slug', 'host_org', 'start_date', 'end_date',
    'start_time', 'end_time', 'location', 'website_url', 'image_url',
    'recurrence', 'sort_order', 'description', 'short_description',
    'is_signature_event', 'status', 'created_at', 'keywordNames', 'cost',
];
exports.rebuildWidgetJson = (0, firestore_2.onDocumentWritten)({ document: 'events/{eventId}', region: REGION }, async () => {
    const snap = await db.collection('events')
        .where('status', '==', 'published')
        .where('deleted_at', '==', null)
        .get();
    const events = snap.docs.map((doc) => {
        const d = doc.data();
        const out = { id: doc.id };
        for (const f of WIDGET_FIELDS) {
            if (f === 'id')
                continue;
            out[f] = d[f] ?? null;
        }
        // keywordNames stays as-is; the widget maps it to `keywords`
        // (lowercased) for the renderers.
        return out;
    });
    // Undated events last, then by start_date.
    events.sort((a, b) => {
        const sa = String(a.start_date ?? '9999');
        const sb = String(b.start_date ?? '9999');
        return sa < sb ? -1 : sa > sb ? 1 : 0;
    });
    // Bare array — the widget's fetchEvents expects a top-level array.
    const body = JSON.stringify(events);
    await (0, storage_1.getStorage)().bucket(EVENTS_BUCKET).file('widget/events.json').save(body, {
        contentType: 'application/json',
        metadata: { cacheControl: 'public, max-age=300' },
    });
});
// Silence unused-import warnings for the converter type (kept for future use).
void null;
// ---------------------------------------------------------------------------
// suggestEventImages — page-image sourcing for the candidate panel
// (implementation in ./imageSuggest; Dave's request, 2027-01-01)
// ---------------------------------------------------------------------------
var imageSuggest_1 = require("./imageSuggest");
Object.defineProperty(exports, "suggestEventImages", { enumerable: true, get: function () { return imageSuggest_1.suggestEventImages; } });
//# sourceMappingURL=index.js.map