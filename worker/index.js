/**
 * Design View Worker: static assets + POST /api/lead.
 * Optional bindings/secrets (none are required for the site to work):
 *   DB               D1 database, table from worker/schema.sql
 *   LEAD_WEBHOOK     URL that receives the lead as JSON (Slack, Zapier, Make, n8n…)
 *   TURNSTILE_SECRET Cloudflare Turnstile secret key (enables bot check when set)
 * With neither DB nor LEAD_WEBHOOK the endpoint answers 503 and the page falls
 * back to the copy-and-paste flow.
 */
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);

async function handleLead(request, env) {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (!(request.headers.get('content-type') || '').includes('application/json')) return json({ error: 'bad_type' }, 415);
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) return json({ error: 'forbidden' }, 403);

  const raw = await request.text();
  if (raw.length > 6000) return json({ error: 'too_large' }, 413);
  let b;
  try { b = JSON.parse(raw); } catch { return json({ error: 'bad_json' }, 400); }

  if (b.website) return json({ ok: true }); // honeypot: pretend success
  const lead = {
    name: clean(b.name, 120),
    contact: clean(b.contact, 160),
    message: clean(b.message, 2000),
    lang: b.lang === 'ar' ? 'ar' : 'en',
  };
  if (lead.name.length < 2 || lead.contact.length < 5 || lead.message.length < 5) return json({ error: 'invalid' }, 422);

  if (env.TURNSTILE_SECRET) {
    const form = new FormData();
    form.set('secret', env.TURNSTILE_SECRET);
    form.set('response', clean(b.token, 4096));
    form.set('remoteip', request.headers.get('cf-connecting-ip') || '');
    const v = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    const r = await v.json().catch(() => ({}));
    if (!r.success) return json({ error: 'bot_check_failed' }, 403);
  }

  if (!env.DB && !env.LEAD_WEBHOOK) return json({ error: 'not_configured' }, 503);

  const tasks = [];
  if (env.DB) {
    tasks.push(env.DB.prepare('INSERT INTO leads (name, contact, message, lang, created_at) VALUES (?1, ?2, ?3, ?4, ?5)')
      .bind(lead.name, lead.contact, lead.message, lead.lang, new Date().toISOString()).run());
  }
  if (env.LEAD_WEBHOOK) {
    tasks.push(fetch(env.LEAD_WEBHOOK, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: `New Design View lead: ${lead.name} (${lead.contact})\n${lead.message}`, ...lead }),
    }).then(r => { if (!r.ok) throw new Error('webhook ' + r.status); }));
  }
  const results = await Promise.allSettled(tasks);
  if (results.every(r => r.status === 'rejected')) return json({ error: 'delivery_failed' }, 502);
  return json({ ok: true });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/lead') return handleLead(request, env);
    if (pathname.startsWith('/api/')) return json({ error: 'not_found' }, 404);
    return env.ASSETS.fetch(request);
  },
};
