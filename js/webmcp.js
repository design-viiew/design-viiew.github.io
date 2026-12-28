'use strict';
/* Design View — WebMCP browser tool registration (window.toolManager + document/navigator.modelContext fallback) */
(() => {
  const ORIGIN = 'https://design-viiew.github.io';
  const PLANS = [
    { index: 0, id: 'apartment', name: 'Apartment', price: 800, days: 5 },
    { index: 1, id: 'villa', name: 'Villa or duplex', price: 1400, days: 8 },
    { index: 2, id: 'tower', name: 'City & tower', price: 2200, days: 12 }
  ];
  const EXTRAS = [
    { index: 0, id: 'daylight', name: 'Daylight and sunset control', price: 150, days: 1 },
    { index: 1, id: 'appliances', name: 'Interactive appliances, taps and cabinets', price: 180, days: 2 },
    { index: 2, id: 'materials', name: 'Material and drawing views', price: 120, days: 1 }
  ];
  const ROOMS = [
    { id: 'reception', name: 'Living Room' },
    { id: 'terrace', name: 'Sky Terrace' },
    { id: 'kitchen', name: 'Oak Kitchen' },
    { id: 'spa', name: 'Private Spa' },
    { id: 'bedroom', name: 'Master Suite' },
    { id: 'cinema', name: 'Home Cinema' }
  ];

  const controller = new AbortController();
  addEventListener('pagehide', () => controller.abort(), { once: true });

  function registerOne(spec) {
    try {
      if (window.toolManager && typeof window.toolManager.registerTool === 'function') {
        return window.toolManager.registerTool({
          name: spec.name,
          naturalLanguageProperties: {
            title: spec.title,
            description: spec.description,
            inputSchema: spec.inputSchema,
            outputSchema: spec.outputSchema,
            annotations: spec.annotations
          },
          execute: spec.execute
        }, { signal: controller.signal });
      }
      const ctx = (document.modelContext && typeof document.modelContext.registerTool === 'function')
        ? document.modelContext
        : (navigator.modelContext && typeof navigator.modelContext.registerTool === 'function' ? navigator.modelContext : null);
      if (ctx) {
        return ctx.registerTool({
          name: spec.name,
          title: spec.title,
          description: spec.description,
          inputSchema: spec.inputSchema,
          annotations: spec.annotations,
          execute: spec.execute
        }, { signal: controller.signal });
      }
    } catch {
      // Ignore host implementations that reject optional options or duplicate registrations.
    }
    return null;
  }

  const isTourPage = !!document.getElementById('viewport-shell');

  const tools = isTourPage ? [
    {
      name: 'navigate_tour_room',
      title: 'Navigate Central Park Tower 3D Tour Room',
      description: 'Jump to one of the six walkable interior spaces (reception, kitchen, terrace, spa, bedroom, cinema) or return to the 3D exterior tower view.',
      inputSchema: {
        type: 'object',
        properties: {
          room: {
            type: 'string',
            enum: ['reception', 'kitchen', 'terrace', 'spa', 'bedroom', 'cinema', 'exterior'],
            description: 'Target room (including corner master bedroom suite) or exterior tower view'
          }
        },
        required: ['room']
      },
      outputSchema: {
        type: 'object',
        properties: {
          room: { type: 'string' },
          url: { type: 'string' },
          switched: { type: 'boolean' }
        }
      },
      annotations: { readOnlyHint: false, idempotentHint: true },
      execute: async ({ room }) => {
        if (room === 'exterior') {
          const btn = document.getElementById('btn-back-exterior');
          if (btn) btn.click();
          return { room, url: ORIGIN + '/tour.html#/room=exterior', switched: !!btn };
        }
        const tab = document.querySelector('.room-tab[data-scene="' + room + '"]');
        if (tab) tab.click();
        return { room, url: ORIGIN + '/tour.html#/room=' + encodeURIComponent(room), switched: !!tab };
      }
    },
    {
      name: 'toggle_interior_feature',
      title: 'Toggle Interactive Apartment Feature',
      description: 'Toggle interactive controls inside the walkable 3D residence such as sofa seating, TV, fireplace, ceiling lights, cove LED, faucets, fridge, ovens, cabinets, curtains, or balcony glass door.',
      inputSchema: {
        type: 'object',
        properties: {
          feature: {
            type: 'string',
            enum: ['seat', 'bed', 'sleep', 'tv', 'fire', 'lights', 'led', 'water', 'fridge', 'oven', 'cabinets', 'curtains', 'balcony', 'material'],
            description: 'Interactive room control to toggle (including lie on king bed & sleep mode)'
          }
        },
        required: ['feature']
      },
      outputSchema: {
        type: 'object',
        properties: {
          feature: { type: 'string' },
          active: { type: 'boolean' },
          label: { type: 'string' }
        }
      },
      annotations: { readOnlyHint: false },
      execute: async ({ feature }) => {
        const el = document.getElementById('ctrl-' + feature);
        if (!el) return { feature, active: false, label: 'Control unavailable' };
        el.click();
        return {
          feature,
          active: el.classList.contains('active'),
          label: (el.textContent || '').trim()
        };
      }
    }
  ] : [
    {
      name: 'get_studio_catalog',
      title: 'Get Design View Studio Catalog',
      description: 'Return Design View studio details, Central Park Tower 40-floor tower specs, the six walkable apartment rooms, and starting USD pricing packages.',
      inputSchema: { type: 'object', properties: {} },
      outputSchema: {
        type: 'object',
        properties: {
          studio: { type: 'string' },
          rooms: { type: 'array' },
          plans: { type: 'array' },
          extras: { type: 'array' }
        }
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
      execute: async () => ({
        studio: 'Design View',
        website: ORIGIN + '/',
        tourUrl: ORIGIN + '/tour.html#/room=reception',
        rooms: ROOMS.map(r => ({ ...r, url: ORIGIN + '/tour.html#/room=' + r.id })),
        plans: PLANS,
        extras: EXTRAS
      })
    },
    {
      name: 'calculate_tour_quote',
      title: 'Calculate Custom 3D Tour Starting Quote',
      description: 'Compute a starting USD estimate and turnaround time for a custom Design View 3D architectural tour, update the page configurator, and return a shareable brief.',
      inputSchema: {
        type: 'object',
        properties: {
          plan: {
            type: 'string',
            enum: ['apartment', 'villa', 'tower'],
            description: 'Property package: apartment ($800), villa ($1,400), or tower ($2,200)'
          },
          area_m2: {
            type: 'number',
            minimum: 60,
            maximum: 1500,
            description: 'Approximate floor area in square meters (recorded in brief)'
          },
          spaces: {
            type: 'integer',
            minimum: 1,
            maximum: 14,
            description: 'Number of key connected spaces (recorded in brief)'
          },
          extras: {
            type: 'array',
            items: { type: 'string', enum: ['daylight', 'appliances', 'materials'] },
            description: 'Optional add-ons: daylight (+$150), appliances (+$180), materials (+$120)'
          }
        },
        required: ['plan']
      },
      outputSchema: {
        type: 'object',
        properties: {
          plan: { type: 'string' },
          startingPriceUsd: { type: 'number' },
          approxDays: { type: 'number' },
          area_m2: { type: 'number' },
          spaces: { type: 'integer' },
          extras: { type: 'array', items: { type: 'string' } },
          quoteUrl: { type: 'string' },
          briefText: { type: 'string' }
        }
      },
      annotations: { readOnlyHint: false, idempotentHint: true },
      execute: async ({ plan, area_m2, spaces, extras = [] }) => {
        const chosenPlan = PLANS.find(p => p.id === plan) || PLANS[0];
        const planButtons = document.querySelectorAll('#plans .plan');
        if (planButtons[chosenPlan.index]) planButtons[chosenPlan.index].click();

        const areaInput = document.getElementById('scope-area');
        const roomsInput = document.getElementById('scope-rooms');
        const areaVal = Number.isFinite(area_m2) ? Math.min(1500, Math.max(60, Math.round(area_m2 / 20) * 20)) : Number(areaInput?.value || 180);
        const spaceVal = Number.isFinite(spaces) ? Math.min(14, Math.max(1, Math.round(spaces))) : Number(roomsInput?.value || 5);
        if (areaInput) { areaInput.value = String(areaVal); areaInput.dispatchEvent(new Event('input', { bubbles: true })); }
        if (roomsInput) { roomsInput.value = String(spaceVal); roomsInput.dispatchEvent(new Event('input', { bubbles: true })); }

        const selectedExtras = EXTRAS.filter(e => extras.includes(e.id));
        const extraInputs = document.querySelectorAll('#extras input[type="checkbox"]');
        extraInputs.forEach((inp, idx) => {
          const want = selectedExtras.some(e => e.index === idx);
          if (inp.checked !== want) {
            inp.checked = want;
            inp.dispatchEvent(new Event('change', { bubbles: true }));
          }
        });

        const startingPriceUsd = selectedExtras.reduce((s, e) => s + e.price, chosenPlan.price);
        const approxDays = selectedExtras.reduce((s, e) => s + e.days, chosenPlan.days);
        const params = new URLSearchParams();
        params.set('plan', String(chosenPlan.index));
        params.set('scope-area', String(areaVal));
        params.set('scope-rooms', String(spaceVal));
        selectedExtras.forEach(e => params.append('extra', String(e.index)));

        const extrasText = selectedExtras.map(e => e.name).join(', ') || 'None';
        const briefText =
          'Hi Design View! I’d like a walkable 3D tour.\n' +
          chosenPlan.name + ' · $' + startingPriceUsd.toLocaleString('en-US') + ' USD · Approx. ' + approxDays + ' days\n' +
          'Approx. area: ' + areaVal + ' m² · Spaces: ' + spaceVal + '\n' +
          'Extras: ' + extrasText + '\n' +
          'Can you confirm the quote and earliest start date?';

        return {
          plan: chosenPlan.name,
          startingPriceUsd,
          approxDays,
          area_m2: areaVal,
          spaces: spaceVal,
          extras: selectedExtras.map(e => e.name),
          quoteUrl: ORIGIN + '/?' + params.toString() + '#pricing',
          briefText
        };
      }
    },
    {
      name: 'preview_room',
      title: 'Preview Central Park Tower Interior Room',
      description: 'Switch the homepage walkable interiors deck to a specific room and return its direct 3D tour link.',
      inputSchema: {
        type: 'object',
        properties: {
          room: {
            type: 'string',
            enum: ['reception', 'terrace', 'kitchen', 'spa', 'bedroom', 'cinema'],
            description: 'Room identifier to preview'
          }
        },
        required: ['room']
      },
      outputSchema: {
        type: 'object',
        properties: {
          room: { type: 'string' },
          name: { type: 'string' },
          tourUrl: { type: 'string' }
        }
      },
      annotations: { readOnlyHint: false, idempotentHint: true },
      execute: async ({ room }) => {
        const idx = ROOMS.findIndex(r => r.id === room);
        const picked = ROOMS[idx >= 0 ? idx : 0];
        const thumbs = document.querySelectorAll('#thumbs button');
        if (idx >= 0 && thumbs[idx]) thumbs[idx].click();
        return {
          room: picked.id,
          name: picked.name,
          tourUrl: ORIGIN + '/tour.html#/room=' + picked.id
        };
      }
    },
    {
      name: 'control_tower_view',
      title: 'Control Live 3D Central Park Tower Tower View',
      description: 'Change the live 3D Central Park Tower hero atmosphere (day, dusk, night, storm) or camera angle (hero, podium, crown, cityview).',
      inputSchema: {
        type: 'object',
        properties: {
          atmosphere: {
            type: 'string',
            enum: ['day', 'dusk', 'night', 'storm'],
            description: 'Time-of-day and weather preset'
          },
          camera: {
            type: 'string',
            enum: ['hero', 'podium', 'crown', 'cityview'],
            description: 'Exterior camera angle preset'
          }
        }
      },
      outputSchema: {
        type: 'object',
        properties: {
          atmosphere: { type: 'string' },
          camera: { type: 'string' },
          applied: { type: 'boolean' }
        }
      },
      annotations: { readOnlyHint: false, idempotentHint: true },
      execute: async ({ atmosphere, camera }) => {
        let applied = false;
        const todMap = { day: '0.22', dusk: '0.72', night: '0.95', storm: '0.86' };
        if (atmosphere && todMap[atmosphere]) {
          const btn = document.querySelector('.dv-pill-group button[data-tod="' + todMap[atmosphere] + '"]');
          if (btn) { btn.click(); applied = true; }
        }
        if (camera) {
          const camBtn = document.querySelector('.dv-pill-group button[data-cam="' + camera + '"]');
          if (camBtn) { camBtn.click(); applied = true; }
        }
        return { atmosphere: atmosphere || 'unchanged', camera: camera || 'unchanged', applied };
      }
    }
  ];

  function registerAll() {
    tools.forEach(registerOne);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', registerAll, { once: true });
  } else {
    registerAll();
  }
})();
