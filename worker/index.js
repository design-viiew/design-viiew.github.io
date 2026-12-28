/**
 * Design View Cloudflare Worker — Static Assets + Lead API + Full Agent-Ready Layer
 *
 * Capabilities (zero impact on human browsers / 3D animations):
 *   1. RFC 8288 Link response headers on HTML pages (api-catalog, ai-catalog, service-doc)
 *   2. Markdown for Agents (`Accept: text/markdown` -> text/markdown; charset=utf-8 + Vary: Accept)
 *   3. SEP-2127 MCP Server Card (`GET /mcp/server-card`, application/mcp-server-card+json)
 *      + Streamable HTTP MCP Server (`POST /mcp`, JSON-RPC 2.0)
 *   4. A2A Agent Card (`GET /.well-known/agent-card.json`)
 *      + A2A JSON-RPC 2.0 Endpoint (`POST /a2a`)
 *   5. Spec-exact Content-Type & CORS headers on /.well-known/api-catalog and /.well-known/ai-catalog.json
 *   6. Existing POST /api/lead handler (D1 DB + optional webhook + Turnstile)
 */

const STUDIO_DATA = {
  name: 'Design View',
  tagline: 'Walk through the unbuilt.',
  description: 'Photoreal, browser-based walkable 3D architectural tours for apartments, villas and towers.',
  totalFloors: 40,
  rooms: [
    { id: 'reception', name: 'Living Room', highlights: 'Olive tree under skylight oculus, bouclé sofa seating, OLED TV, fireplace' },
    { id: 'kitchen', name: 'Oak Kitchen', highlights: 'Sub-Zero French-door fridge, double ovens, cooktop, cabinets, brass faucet' },
    { id: 'terrace', name: 'Sky Terrace', highlights: 'Sliding glass doors, outdoor fire bowl, Dubai Hills sunset view' },
    { id: 'spa', name: 'Private Spa', highlights: 'Planar mirror reflection, Nero Marquina sinks, dual faucets, rain shower' },
    { id: 'bedroom', name: 'Master Suite', highlights: 'Corner skyline glass, sculpted king bed, interactive Lie / Sleep mode' },
    { id: 'cinema', name: 'Home Cinema', highlights: '4K screening wall with animated twilight skyline loop, dimmed lights' }
  ],
  plans: [
    { index: 0, id: 'apartment', name: 'Apartment', priceUsd: 800, days: 5 },
    { index: 1, id: 'villa', name: 'Villa or duplex', priceUsd: 1400, days: 8 },
    { index: 2, id: 'tower', name: 'City & tower', priceUsd: 2200, days: 12 }
  ],
  extras: [
    { index: 0, id: 'daylight', name: 'Daylight and sunset control', priceUsd: 150, days: 1 },
    { index: 1, id: 'appliances', name: 'Interactive appliances, taps and cabinets', priceUsd: 180, days: 2 },
    { index: 2, id: 'materials', name: 'Material and drawing views', priceUsd: 120, days: 1 }
  ]
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id'
};

const LINK_HEADER =
  '</.well-known/api-catalog>; rel="api-catalog", ' +
  '</.well-known/ai-catalog.json>; rel="ai-catalog", ' +
  '</docs/api.md>; rel="service-doc", ' +
  '</llms.txt>; rel="describedby"';

const json = (body, status = 200, extraHeaders = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extraHeaders }
  });

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);

function computeQuote(args = {}) {
  const plan = STUDIO_DATA.plans.find((p) => p.id === args.plan) || STUDIO_DATA.plans[0];
  const extraIds = Array.isArray(args.extras) ? args.extras : [];
  const chosenExtras = STUDIO_DATA.extras.filter((e) => extraIds.includes(e.id));
  const area = Number.isFinite(args.area_m2) ? Math.min(1500, Math.max(60, Math.round(args.area_m2))) : 180;
  const spaces = Number.isFinite(args.spaces) ? Math.min(14, Math.max(1, Math.round(args.spaces))) : 6;
  const startingPriceUsd = chosenExtras.reduce((sum, e) => sum + e.priceUsd, plan.priceUsd);
  const approxDays = chosenExtras.reduce((sum, e) => sum + e.days, plan.days);
  return {
    plan: plan.name,
    startingPriceUsd,
    approxDays,
    area_m2: area,
    spaces,
    extras: chosenExtras.map((e) => e.name),
    note: 'Starting estimate only; final fee follows floor-plan review.'
  };
}

function buildMarkdownPage(origin, pathname) {
  const roomLines = STUDIO_DATA.rooms
    .map((r) => `- **[${r.name}](${origin}/tour.html#/room=${r.id})**: ${r.highlights}`)
    .join('\n');
  const planLines = STUDIO_DATA.plans
    .map((p) => `- **${p.name}**: From $${p.priceUsd.toLocaleString('en-US')} USD · Approx. ${p.days} days`)
    .join('\n');
  const extraLines = STUDIO_DATA.extras
    .map((e) => `- **${e.name}**: +$${e.priceUsd} USD (+${e.days} ${e.days === 1 ? 'day' : 'days'})`)
    .join('\n');

  if (pathname.startsWith('/tour')) {
    return `# Design View — Burj Al Waha 3D Walkable Tour

Walk freely through all six rooms of the Burj Al Waha penthouse in WebGL 2, or orbit the 40-floor tower with Day, Dusk, Night, and Storm lighting.

## Six Walkable Rooms

${roomLines}
- **[Exterior Tower (40 Floors)](${origin}/tour.html#/room=exterior)**: 360° orbit with floor picker (\`#/fl=1\` to \`#/fl=40\`)

## Interactive Features

- First-person walking (WASD / arrows / click-on-floor / mobile touch pad) + synthesized footsteps
- Living Room: sit on bouclé sofa, toggle OLED TV & linear travertine fireplace
- Master Suite: lie on sculpted king bed facing the skyline & toggle Sleep mode
- Kitchen: fridge, double ovens, cooktop, cabinets & brass faucet with water physics
- Spa Bath: real-time planar mirror, Nero Marquina sinks, dual faucets & rain shower
- Finishes switcher: Travertine, Smoked Walnut, Calacatta
`;
  }

  return `# Design View — Burj Al Waha · Walkable 3D Architectural Tours

> ${STUDIO_DATA.description}

## Live Experiences

- [Homepage & Live 3D Tower](${origin}/)
- [Walkable 3D Tour (6 Rooms)](${origin}/tour.html#/room=reception)
- [Projects Directory](${origin}/projects.html)

## Burj Al Waha Show Apartment (6 Rooms)

${roomLines}

## Starting USD Packages

${planLines}

### Optional Extras

${extraLines}

## Machine-Readable Discovery

- ARD / AI Catalog: ${origin}/.well-known/ai-catalog.json
- API Catalog (RFC 9727): ${origin}/.well-known/api-catalog
- MCP Server Card (SEP-2127): ${origin}/mcp/server-card
- A2A Agent Card: ${origin}/.well-known/agent-card.json
- Agent Skills Index: ${origin}/.well-known/agent-skills/index.json
- OpenAPI 3.1 Spec: ${origin}/docs/openapi.json
`;
}

function buildMcpServerCard(origin) {
  const host = new URL(origin).hostname;
  const revDns = host.split('.').reverse().join('.');
  return {
    $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
    name: `${revDns}/design-view`,
    version: '1.0.0',
    title: 'Design View 3D Tours',
    description: 'Explore Burj Al Waha 6-room 3D tours and estimate custom tour pricing in USD.',
    remotes: [{ type: 'streamable-http', url: `${origin}/mcp` }]
  };
}

function buildA2AAgentCard(origin) {
  return {
    name: 'Design View Concierge',
    description: 'Architectural 3D tour concierge providing Burj Al Waha room deep links, 40-floor specs, and custom USD tour quotes.',
    version: '1.0.0',
    supportedInterfaces: [
      { url: `${origin}/a2a`, protocolBinding: 'JSONRPC', protocolVersion: '1.0' }
    ],
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ['text/plain', 'application/json'],
    defaultOutputModes: ['text/plain', 'application/json'],
    skills: [
      {
        id: 'room-guide',
        name: 'Burj Al Waha Room & Floor Guide',
        description: 'Return deep-link URLs and highlights for the 6 walkable apartment rooms and 40 tower floors.',
        tags: ['architecture', '3d-tour', 'real-estate', 'rooms']
      },
      {
        id: 'quote-estimator',
        name: 'Custom 3D Tour Quote Estimator',
        description: 'Estimate starting USD pricing and delivery timeline for apartments, villas, and towers.',
        tags: ['pricing', 'quote', 'usd']
      }
    ]
  };
}

function buildWorkerAiCatalog(origin, existingJson) {
  const host = new URL(origin).hostname;
  const baseEntries = Array.isArray(existingJson?.entries) ? existingJson.entries : [];
  const hasMcp = baseEntries.some((e) => e.type === 'application/mcp-server-card+json');
  const hasA2A = baseEntries.some((e) => e.type === 'application/json' && String(e.url || '').includes('agent-card.json'));
  const extras = [];
  if (!hasMcp) {
    extras.push({
      identifier: `urn:air:${host}:design-view:mcp`,
      displayName: 'Design View MCP Server',
      type: 'application/mcp-server-card+json',
      url: `${origin}/mcp/server-card`,
      representativeQueries: [
        'calculate a quote for a Design View villa 3D tour',
        'get deep link for the Burj Al Waha master bedroom'
      ]
    });
  }
  if (!hasA2A) {
    extras.push({
      identifier: `urn:air:${host}:design-view:a2a`,
      displayName: 'Design View A2A Concierge',
      type: 'application/json',
      url: `${origin}/.well-known/agent-card.json`,
      representativeQueries: [
        'talk to the Design View 3D tour concierge',
        'ask about Burj Al Waha floors and USD pricing'
      ]
    });
  }
  return {
    specVersion: '0.9',
    host: { displayName: 'Design View', identifier: `did:web:${host}` },
    entries: [...baseEntries, ...extras]
  };
}

const MCP_TOOLS = [
  {
    name: 'get_studio_catalog',
    description: 'Get Design View studio overview, 40-floor Burj Al Waha specs, all 6 walkable rooms, and USD pricing.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'calculate_tour_quote',
    description: 'Calculate starting USD estimate and delivery days for a custom Design View 3D tour.',
    inputSchema: {
      type: 'object',
      properties: {
        plan: { type: 'string', enum: ['apartment', 'villa', 'tower'] },
        area_m2: { type: 'number', minimum: 60, maximum: 1500 },
        spaces: { type: 'integer', minimum: 1, maximum: 14 },
        extras: { type: 'array', items: { type: 'string', enum: ['daylight', 'appliances', 'materials'] } }
      },
      required: ['plan']
    }
  },
  {
    name: 'get_room_info',
    description: 'Get highlights and direct WebGL tour URL for a specific Burj Al Waha room.',
    inputSchema: {
      type: 'object',
      properties: {
        room: { type: 'string', enum: ['reception', 'kitchen', 'terrace', 'spa', 'bedroom', 'cinema'] }
      },
      required: ['room']
    }
  }
];

async function handleMcp(request, origin) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== 'POST') {
    return json({ error: 'Use HTTP POST with JSON-RPC 2.0 (see GET /mcp/server-card).' }, 405, CORS_HEADERS);
  }
  let rpc;
  try { rpc = await request.json(); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400, CORS_HEADERS); }
  const id = rpc.id ?? null;

  if (rpc.method === 'initialize') {
    return json({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: rpc.params?.protocolVersion || '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: 'design-view', version: '1.0.0' }
      }
    }, 200, CORS_HEADERS);
  }
  if (rpc.method === 'tools/list') {
    return json({ jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } }, 200, CORS_HEADERS);
  }
  if (rpc.method === 'tools/call') {
    const name = rpc.params?.name;
    const args = rpc.params?.arguments || {};
    let payload;
    if (name === 'get_studio_catalog') {
      payload = { ...STUDIO_DATA, origin, rooms: STUDIO_DATA.rooms.map((r) => ({ ...r, url: `${origin}/tour.html#/room=${r.id}` })) };
    } else if (name === 'calculate_tour_quote') {
      payload = computeQuote(args);
    } else if (name === 'get_room_info') {
      const r = STUDIO_DATA.rooms.find((x) => x.id === args.room) || STUDIO_DATA.rooms[0];
      payload = { ...r, url: `${origin}/tour.html#/room=${r.id}` };
    } else {
      return json({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } }, 404, CORS_HEADERS);
    }
    return json({
      jsonrpc: '2.0',
      id,
      result: { content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }], structuredContent: payload }
    }, 200, CORS_HEADERS);
  }
  if (rpc.method === 'ping' || rpc.method === 'notifications/initialized') {
    return json({ jsonrpc: '2.0', id, result: {} }, 200, CORS_HEADERS);
  }
  return json({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } }, 404, CORS_HEADERS);
}

async function handleA2A(request, origin) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== 'POST') return json({ error: 'Use HTTP POST JSON-RPC 2.0.' }, 405, CORS_HEADERS);
  let rpc;
  try { rpc = await request.json(); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400, CORS_HEADERS); }
  const id = rpc.id ?? null;
  const userText = (rpc.params?.message?.parts || []).map((p) => p.text || '').join(' ').toLowerCase();
  let replyText;
  if (/price|cost|quote|usd|villa|tower|apartment/.test(userText)) {
    const plan = /tower/.test(userText) ? 'tower' : (/villa|duplex/.test(userText) ? 'villa' : 'apartment');
    const q = computeQuote({ plan });
    replyText = `${q.plan} starts at $${q.startingPriceUsd.toLocaleString('en-US')} USD (approx. ${q.approxDays} days). Customize at ${origin}/#pricing.`;
  } else {
    const list = STUDIO_DATA.rooms.map((r) => `${r.name} (${origin}/tour.html#/room=${r.id})`).join(', ');
    replyText = `Design View's Burj Al Waha has 40 floors and 6 walkable 3D rooms: ${list}.`;
  }
  return json({
    jsonrpc: '2.0',
    id,
    result: {
      role: 'agent',
      parts: [{ type: 'text', text: replyText }]
    }
  }, 200, CORS_HEADERS);
}

async function handleLead(request, env) {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (!(request.headers.get('content-type') || '').includes('application/json')) return json({ error: 'bad_type' }, 415);
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) return json({ error: 'forbidden' }, 403);

  const raw = await request.text();
  if (raw.length > 6000) return json({ error: 'too_large' }, 413);
  let b;
  try { b = JSON.parse(raw); } catch { return json({ error: 'bad_json' }, 400); }

  if (b.website) return json({ ok: true });
  const lead = {
    name: clean(b.name, 120),
    contact: clean(b.contact, 160),
    message: clean(b.message, 2000),
    lang: b.lang === 'ar' ? 'ar' : 'en'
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
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: `New Design View lead: ${lead.name} (${lead.contact})\n${lead.message}`, ...lead })
    }).then((r) => { if (!r.ok) throw new Error('webhook ' + r.status); }));
  }
  const results = await Promise.allSettled(tasks);
  if (results.every((r) => r.status === 'rejected')) return json({ error: 'delivery_failed' }, 502);
  return json({ ok: true });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname, origin } = url;

    if (pathname === '/api/lead') return handleLead(request, env);
    if (pathname === '/mcp') return handleMcp(request, origin);
    if (pathname === '/a2a') return handleA2A(request, origin);

    if (pathname === '/mcp/server-card' || pathname === '/.well-known/mcp/server-card.json') {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
      return new Response(JSON.stringify(buildMcpServerCard(origin), null, 2), {
        status: 200,
        headers: {
          'content-type': 'application/mcp-server-card+json; charset=utf-8',
          'cache-control': 'public, max-age=3600',
          ...CORS_HEADERS
        }
      });
    }

    if (pathname === '/.well-known/agent-card.json') {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
      return new Response(JSON.stringify(buildA2AAgentCard(origin), null, 2), {
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'public, max-age=3600',
          ...CORS_HEADERS
        }
      });
    }

    if (pathname === '/.well-known/ai-catalog.json') {
      const assetRes = await env.ASSETS.fetch(request);
      const existing = assetRes.ok ? await assetRes.json().catch(() => ({})) : {};
      return new Response(JSON.stringify(buildWorkerAiCatalog(origin, existing), null, 2), {
        status: 200,
        headers: {
          'content-type': 'application/ai-catalog+json; charset=utf-8',
          'cache-control': 'public, max-age=3600',
          ...CORS_HEADERS
        }
      });
    }

    if (pathname === '/.well-known/api-catalog') {
      const assetRes = await env.ASSETS.fetch(request);
      if (!assetRes.ok) return assetRes;
      const body = await assetRes.text();
      return new Response(body, {
        status: 200,
        headers: {
          'content-type': 'application/linkset+json; charset=utf-8',
          'cache-control': 'public, max-age=3600',
          ...CORS_HEADERS
        }
      });
    }

    if (pathname.startsWith('/api/')) {
      const assetRes = await env.ASSETS.fetch(request);
      if (assetRes.ok) return assetRes;
      return json({ error: 'not_found' }, 404);
    }

    // Markdown for Agents content negotiation on HTML pages
    const isHtmlPath = pathname === '/' || pathname === '/index.html' || pathname === '/tour.html' || pathname === '/projects.html';
    const accept = request.headers.get('accept') || '';
    if (isHtmlPath && accept.includes('text/markdown')) {
      return new Response(buildMarkdownPage(origin, pathname), {
        status: 200,
        headers: {
          'content-type': 'text/markdown; charset=utf-8',
          vary: 'Accept',
          link: LINK_HEADER,
          'cache-control': 'public, max-age=300'
        }
      });
    }

    const res = await env.ASSETS.fetch(request);
    if (!isHtmlPath) return res;

    // Attach RFC 8288 Link header & Vary: Accept on HTML responses without altering body/animations
    const nextHeaders = new Headers(res.headers);
    nextHeaders.set('Link', LINK_HEADER);
    nextHeaders.set('Vary', 'Accept');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: nextHeaders });
  }
};
