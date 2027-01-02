"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.suggestEventImages = void 0;
exports.extractImages = extractImages;
/**
 * suggestEventImages — image sourcing for the candidate review panel
 * (Dave's request, 2027-01-01: "need a way to source an image").
 *
 * The admin is a static page and cannot read other sites' pages from the
 * browser (CORS), so the page fetch happens here. Given the candidate's
 * listing URL and the host/venue's own page URL, this returns candidate
 * image URLs found on those pages — the page's featured image (og:image /
 * twitter:image) first, then <img> sources in page order. The panel shows
 * them as thumbnails and Dave picks; nothing is written by this function.
 * The venue's Places-record photo is read by the client directly from
 * Firestore (same project), so it is not part of this call.
 */
const https_1 = require("firebase-functions/v2/https");
const REGION = 'us-west1';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
async function fetchHtml(url) {
    try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 10000);
        const res = await fetch(url, {
            headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
            signal: ctrl.signal,
            redirect: 'follow',
        });
        clearTimeout(timer);
        if (!res.ok)
            return null;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('html'))
            return null;
        return await res.text();
    }
    catch {
        return null;
    }
}
function extractImages(html, baseUrl) {
    const out = [];
    const seen = new Set();
    const push = (raw, via) => {
        if (!raw)
            return;
        try {
            const u = new URL(raw.trim(), baseUrl);
            if (!/^https?:$/.test(u.protocol))
                return;
            const href = u.toString();
            if (seen.has(href))
                return;
            if (/\.(svg|gif|ico)(\?|#|$)/i.test(href))
                return;
            if (/(sprite|pixel|spacer|blank|1x1|tracking|beacon|placeholder)/i.test(href))
                return;
            seen.add(href);
            out.push({ url: href, via });
        }
        catch {
            /* not a usable URL — skip */
        }
    };
    const metaContent = (prop) => {
        const tag = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*>`, 'i'));
        if (!tag)
            return null;
        const c = tag[0].match(/content=["']([^"']+)["']/i);
        return c ? c[1] : null;
    };
    push(metaContent('og:image'), 'the page’s featured image');
    push(metaContent('twitter:image'), 'the page’s featured image');
    const imgRe = /<img[^>]+src=["']([^"']+)["']/gi;
    let m;
    while ((m = imgRe.exec(html)) !== null && out.length < 9) {
        push(m[1], 'image on the page');
    }
    return out.slice(0, 8);
}
exports.suggestEventImages = (0, https_1.onCall)({ region: REGION }, async (request) => {
    if (!request.auth?.uid)
        throw new https_1.HttpsError('unauthenticated', 'Sign-in required.');
    const listingUrl = typeof request.data?.listingUrl === 'string' ? request.data.listingUrl : '';
    const hostUrl = typeof request.data?.hostUrl === 'string' ? request.data.hostUrl : '';
    const result = {
        listing: [],
        host: [],
        listingError: false,
        hostError: false,
    };
    if (listingUrl) {
        const html = await fetchHtml(listingUrl);
        if (html)
            result.listing = extractImages(html, listingUrl);
        else
            result.listingError = true;
    }
    if (hostUrl && hostUrl !== listingUrl) {
        const html = await fetchHtml(hostUrl);
        if (html)
            result.host = extractImages(html, hostUrl);
        else
            result.hostError = true;
    }
    return result;
});
//# sourceMappingURL=imageSuggest.js.map