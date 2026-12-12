"use strict";
/**
 * Pure business-logic helpers shared by the Cloud Functions.
 * Behavior must match web/shared/utils/* and the SQL migrations
 * (004 slugify_text, 009 normalize_event_url / events_share_schedule).
 * Kept dependency-free so it can be unit-tested without Firebase.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.slugify = slugify;
exports.normalizeEventUrl = normalizeEventUrl;
exports.schedulesShare = schedulesShare;
exports.normalizeKeywordNames = normalizeKeywordNames;
exports.baseSlugFor = baseSlugFor;
/** Matches web/shared/utils/slugify.ts and migration 004's slugify_text. */
function slugify(s) {
    return s
        .toLowerCase()
        .trim()
        .replace(/[''`]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
}
/** Matches migration 009's normalize_event_url. */
function normalizeEventUrl(input) {
    const t = (input ?? '').trim();
    if (!t)
        return '';
    return t
        .toLowerCase()
        .replace(/^https?:\/\//i, '')
        .replace(/^www\./i, '')
        .replace(/\/+$/, '');
}
/**
 * Matches migration 009's events_share_schedule (null-safe equality,
 * end_date coalesces to start_date, times coalesce to '').
 */
function schedulesShare(a, b) {
    const endA = a.end_date ?? a.start_date;
    const endB = b.end_date ?? b.start_date;
    return (a.start_date ?? null) === (b.start_date ?? null) &&
        endA === endB &&
        (a.start_time ?? '') === (b.start_time ?? '') &&
        (a.end_time ?? '') === (b.end_time ?? '');
}
/** Lowercase, trim, dedupe — matches the publish RPC's keyword normalization. */
function normalizeKeywordNames(names) {
    if (!Array.isArray(names))
        return [];
    return [...new Set(names.map((k) => String(k).trim().toLowerCase()).filter(Boolean))];
}
/** Base slug before uniqueness suffixing: slugify(title) + '-' + date|undated. */
function baseSlugFor(title, startDate) {
    return `${slugify(title)}-${startDate ?? 'undated'}`;
}
//# sourceMappingURL=logic.js.map