// Hot-take submissions for the hidden Thoughts view on bydavemai.com.
//   GET  /takes  -> approved takes, oldest first: [{ text, from }]
//   POST /takes  -> { text } is normalized and stored unapproved, with the
//                   visitor's approximate city/country: { ok, pending }
//   /review/:id?t=TOKEN -> review page with Approve/Delete buttons (linked from
//                          the alert email; TOKEN is an HMAC of the id signed
//                          with the REVIEW_SECRET Worker secret)
// Each new submission emails an alert with the review link and dashboard steps.

const ALLOWED_ORIGINS = ['https://bydavemai.com', 'https://www.bydavemai.com'];
const MAX_LENGTH = 280;
const SUBMISSIONS_PER_HOUR = 5;
const ALERT_FROM = 'alerts@notify.bydavemai.com';
const ALERT_TO = 'david@bydavemai.com';
const API_BASE = 'https://api.bydavemai.com';
const DASHBOARD_D1_URL =
    'https://dash.cloudflare.com/83a98dabfb8925687c99e841265de24f/workers/d1/databases/70b9c292-392c-4bcc-8251-6af877dca437';

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        const cors = corsHeaders(request);

        const reviewMatch = url.pathname.match(/^\/review\/(\d+)$/);
        if (reviewMatch) return review(request, env, Number(reviewMatch[1]), url.searchParams.get('t') || '');

        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
        if (url.pathname !== '/takes') return json({ error: 'Not found' }, 404, cors);

        if (request.method === 'GET') {
            const { results } = await env.DB
                .prepare('SELECT text, city, region, country FROM takes WHERE approved = 1 ORDER BY id LIMIT 500')
                .all();
            const takes = results.map((t) => ({ text: t.text, from: describeLocation(t.city, t.region, t.country) }));
            return json(takes, 200, { ...cors, 'Cache-Control': 'public, max-age=60' });
        }

        if (request.method === 'POST') return submit(request, env, ctx, cors);

        return json({ error: 'Method not allowed' }, 405, cors);
    },
};

async function submit(request, env, ctx, cors) {
    const origin = request.headers.get('Origin');
    if (origin && !ALLOWED_ORIGINS.includes(origin)) return json({ error: 'Forbidden' }, 403, cors);

    let body;
    try {
        body = await request.json();
    } catch {
        return json({ error: 'Invalid request' }, 400, cors);
    }

    const text = normalizeTake(typeof body.text === 'string' ? body.text : '');
    if (!text) return json({ error: 'Write a hot take first.' }, 400, cors);
    if (/https?:\/\/|www\.|\.(com|net|org|io|xyz)\b/i.test(text)) {
        return json({ error: 'No links, please.' }, 400, cors);
    }

    const ipHash = await sha256((request.headers.get('CF-Connecting-IP') || 'unknown') + '|hot-takes');
    const recent = await env.DB
        .prepare("SELECT COUNT(*) AS n FROM takes WHERE ip_hash = ? AND created_at > datetime('now', '-1 hour')")
        .bind(ipHash)
        .first();
    if (recent.n >= SUBMISSIONS_PER_HOUR) return json({ error: 'Slow down a little.' }, 429, cors);

    const duplicate = await env.DB.prepare('SELECT 1 FROM takes WHERE text = ? LIMIT 1').bind(text).first();
    if (!duplicate) {
        // Approximate location from Cloudflare's IP geolocation; the IP itself is never stored
        const cf = request.cf || {};
        const city = cf.city || null;
        const region = cf.region || null;
        const country = cf.country && cf.country !== 'XX' && cf.country !== 'T1' ? cf.country : null;
        const result = await env.DB
            .prepare('INSERT INTO takes (text, ip_hash, city, region, country) VALUES (?, ?, ?, ?, ?)')
            .bind(text, ipHash, city, region, country)
            .run();
        // Send the alert after responding, so a slow or failed email never blocks the visitor
        ctx.waitUntil(sendAlert(env, result.meta.last_row_id, text, [city, region, countryName(country)]));
    }
    return json({ ok: true, pending: true, text }, 201, cors);
}

async function sendAlert(env, id, text, place) {
    try {
        const link = `${API_BASE}/review/${id}?t=${await signId(env, id)}`;
        await env.EMAIL.send({
            from: ALERT_FROM,
            to: ALERT_TO,
            subject: `New hot take #${id}: ${text.slice(0, 60)}`,
            text: `A visitor left a hot take on bydavemai.com:\n\n  "${text}"\n\n` +
                `Submitted from: ${place.filter(Boolean).join(', ') || 'unknown location'}\n` +
                `If approved, it shows as: "${text} — ${describeLocation(place[0], place[1], null, place[2])}"\n\n` +
                `To approve or delete it, open this link and tap a button:\n${link}\n\n` +
                `It stays hidden from visitors until you approve it. The link only works for this take.\n\n` +
                `Changed your mind after approving? Open the same link again anytime and tap Delete.\n` +
                `It comes off your site within about a minute. Keep this email so you have the link.\n\n` +
                `If the link doesn't work, do it in the Cloudflare dashboard instead:\n` +
                `1. Open ${DASHBOARD_D1_URL}\n` +
                `   (sign in as bydavemai@gmail.com). If that doesn't land on the database, go to\n` +
                `   Storage & databases > D1 SQL database > hot-takes.\n` +
                `2. Click the Console tab.\n` +
                `3. Paste ONE of these lines into the box and click Execute:\n` +
                `   To approve:  UPDATE takes SET approved = 1 WHERE id = ${id};\n` +
                `   To delete (before or after approving):  DELETE FROM takes WHERE id = ${id};\n` +
                `4. Changes show on your site within about a minute.`,
        });
    } catch (error) {
        console.error('Alert email failed', error.code || '', error.message);
    }
}

// Review page reached from the alert email's link. Opening it (GET) only shows
// the take; approving or deleting needs a button press (POST), so link scanners
// that pre-open email links can't change anything.
async function review(request, env, id, token) {
    if (!(await verifyId(env, id, token))) return page('Link not valid', '<p>This review link is invalid or incomplete.</p>', 403);

    const take = await env.DB.prepare('SELECT text, approved, city, region, country FROM takes WHERE id = ?').bind(id).first();

    if (request.method === 'POST') {
        const form = await request.formData();
        const action = form.get('action');
        if (!take) return page('Already deleted', '<p>This hot take was already deleted.</p>');
        if (action === 'approve') {
            await env.DB.prepare('UPDATE takes SET approved = 1 WHERE id = ?').bind(id).run();
            return page('Approved', `<blockquote>${escapeHtml(take.text)}</blockquote>` +
                '<p>It will appear on your Thoughts view within about a minute.</p>');
        }
        if (action === 'reject') {
            await env.DB.prepare('DELETE FROM takes WHERE id = ?').bind(id).run();
            return page('Deleted', `<blockquote>${escapeHtml(take.text)}</blockquote>` +
                `<p>This hot take is gone for good${take.approved ? ' and will be off your site within about a minute' : ''}.</p>`);
        }
        return page('Unknown action', '<p>Nothing was changed.</p>', 400);
    }

    if (!take) return page('Already deleted', '<p>This hot take was already deleted.</p>');
    const place = [take.city, take.region, countryName(take.country)].filter(Boolean).join(', ') || 'unknown location';
    const preview = `${take.text} — ${describeLocation(take.city, take.region, take.country)}`;
    const status = take.approved
        ? 'Published on your site. Tap Delete to take it down.'
        : 'Waiting for your approval.';
    const approveButton = take.approved ? '' : '<button name="action" value="approve">Approve</button>';
    return page(`Hot take #${id}`,
        `<blockquote>${escapeHtml(take.text)}</blockquote>` +
        `<p class="muted">Submitted from ${escapeHtml(place)}.<br>Shows on your site as: ${escapeHtml(preview)}</p>` +
        `<p class="muted">${status}</p>` +
        `<form method="post">${approveButton}<button name="action" value="reject" class="danger">Delete</button></form>`);
}

function page(title, body, status = 200) {
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<style>
body{margin:0;padding:48px 24px;background:#000;color:#fff;font:15px/24px -apple-system,BlinkMacSystemFont,"Helvetica Neue",sans-serif}
main{max-width:560px;margin:0 auto}h1{font-size:15px;font-weight:400;margin:0 0 24px}
blockquote{margin:0 0 16px;padding-left:16px;border-left:2px solid #888}.muted{color:#888}
form{display:flex;gap:12px;margin-top:24px}
button{font:inherit;padding:10px 22px;border-radius:4px;border:1px solid #219ab3;background:#219ab3;color:#000;cursor:pointer}
button.danger{background:transparent;border-color:#888;color:#fff}a{color:#219ab3}
</style></head><body><main><h1>${escapeHtml(title)}</h1>${body}
<p class="muted"><a href="https://bydavemai.com">bydavemai.com</a></p></main></body></html>`;
    return new Response(html, {
        status,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
    });
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

async function hmacKey(env) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(env.REVIEW_SECRET),
        { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function signId(env, id) {
    const signature = await crypto.subtle.sign('HMAC', await hmacKey(env), new TextEncoder().encode(`take:${id}`));
    return btoa(String.fromCharCode(...new Uint8Array(signature))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function verifyId(env, id, token) {
    if (!env.REVIEW_SECRET || !/^[A-Za-z0-9_-]{43}$/.test(token)) return false;
    const bytes = Uint8Array.from(atob(token.replace(/-/g, '+').replace(/_/g, '/') + '='), (c) => c.charCodeAt(0));
    return crypto.subtle.verify('HMAC', await hmacKey(env), bytes, new TextEncoder().encode(`take:${id}`));
}

// Public attribution, e.g. "someone in Seattle, Washington, United States".
// Region (state/province) is included when known and not just a repeat of the city.
function describeLocation(city, region, countryCode, countryFullName) {
    const country = countryFullName || countryName(countryCode);
    const parts = [city, region && region !== city ? region : null, country];
    const place = parts.filter(Boolean).join(', ');
    return place ? `someone in ${place}` : 'someone somewhere';
}

function countryName(code) {
    if (!code) return null;
    try {
        return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code;
    } catch {
        return code;
    }
}

// Same cleanup as the site's js/grayscale.js, repeated here so it can't be skipped
function normalizeTake(input) {
    let s = input.replace(/\s+/g, ' ').trim();
    if (!s) return '';
    const letters = s.replace(/[^A-Za-z]/g, '');
    if (letters.length >= 6 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.7) {
        s = s.toLowerCase();
    }
    s = s.replace(/([!?.,])\1+/g, '$1');
    s = s.replace(/\s+([.,!?;:])/g, '$1');
    s = s.replace(/\bi\b/g, 'I');
    s = s.replace(/(^|[.!?]\s+)([a-z])/g, (m, before, c) => before + c.toUpperCase());
    if (!/[.!?]["')\]]?$/.test(s)) s += '.';
    return s.slice(0, MAX_LENGTH);
}

function corsHeaders(request) {
    const origin = request.headers.get('Origin');
    return {
        'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        Vary: 'Origin',
    };
}

function json(data, status, headers) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { ...headers, 'Content-Type': 'application/json' },
    });
}

async function sha256(value) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
