// Hot-take submissions for the hidden Thoughts view on bydavemai.com.
//   GET  /takes  -> approved takes, oldest first: [{ text }]
//   POST /takes  -> { text } is normalized and stored unapproved: { ok, pending }
// Each new submission emails an alert; approve or reject them with review.sh.

const ALLOWED_ORIGINS = ['https://bydavemai.com', 'https://www.bydavemai.com'];
const MAX_LENGTH = 280;
const SUBMISSIONS_PER_HOUR = 5;
const ALERT_FROM = 'alerts@notify.bydavemai.com';
const ALERT_TO = 'david@bydavemai.com';

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        const cors = corsHeaders(request);

        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
        if (url.pathname !== '/takes') return json({ error: 'Not found' }, 404, cors);

        if (request.method === 'GET') {
            const { results } = await env.DB
                .prepare('SELECT text FROM takes WHERE approved = 1 ORDER BY id LIMIT 500')
                .all();
            return json(results, 200, { ...cors, 'Cache-Control': 'public, max-age=60' });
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
        const result = await env.DB.prepare('INSERT INTO takes (text, ip_hash) VALUES (?, ?)').bind(text, ipHash).run();
        // Send the alert after responding, so a slow or failed email never blocks the visitor
        ctx.waitUntil(sendAlert(env, result.meta.last_row_id, text));
    }
    return json({ ok: true, pending: true, text }, 201, cors);
}

async function sendAlert(env, id, text) {
    try {
        await env.EMAIL.send({
            from: ALERT_FROM,
            to: ALERT_TO,
            subject: `New hot take #${id}: ${text.slice(0, 60)}`,
            text: `A visitor left a hot take on bydavemai.com:\n\n  "${text}"\n\n` +
                `To publish it:  ./review.sh approve ${id}\n` +
                `To delete it:   ./review.sh reject ${id}\n\n` +
                `(Run these from the hot-takes-worker folder.)`,
        });
    } catch (error) {
        console.error('Alert email failed', error.code || '', error.message);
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
