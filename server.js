'use strict';

const express = require('express');
const fetch   = require('node-fetch');
const https   = require('https');
const path    = require('path');

const app  = express();
const PORT = process.env.PORT || 3001;
const tlsAgent = new https.Agent({ rejectUnauthorized: false });

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// ─── Corridor Geometry ─────────────────────────────────────────────────────────
const CORRIDORS = [
  {
    id: 'I-10', name: 'I-10', color: '#38bdf8',
    description: 'Santa Monica, CA → Jacksonville, FL  (2,460 mi)',
    states: ['CA','AZ','NM','TX','LA','MS','AL','FL'],
    coordinates: [
      [-118.244,34.052], [-116.216,33.720], [-114.596,33.614],
      [-112.074,33.448], [-110.975,32.222], [-106.769,32.317],
      [-106.488,31.762], [-102.879,30.893], [-98.493,29.421],
      [-95.370,29.760],  [-94.102,30.086],  [-93.217,30.227],
      [-92.020,30.224],  [-91.187,30.448],  [-90.075,29.954],
      [-88.885,30.396],  [-88.043,30.694],  [-87.217,30.421],
      [-84.281,30.438],  [-82.638,30.190],  [-81.656,30.332],
    ],
  },
  {
    id: 'I-20', name: 'I-20', color: '#34d399',
    description: 'Kent, TX → Florence, SC  (1,535 mi)',
    states: ['TX','LA','MS','AL','GA','SC'],
    coordinates: [
      [-103.156,31.079], [-102.078,31.997], [-101.479,32.250],
      [-99.733,32.449],  [-97.798,32.759],  [-97.330,32.755],
      [-96.797,32.781],  [-94.741,32.500],  [-93.750,32.525],
      [-92.119,32.509],  [-90.879,32.353],  [-90.184,32.299],
      [-88.704,32.364],  [-86.803,33.521],  [-85.831,33.660],
      [-84.388,33.749],  [-82.010,33.470],  [-81.045,33.999],
      [-79.792,34.195],
    ],
  },
];

// ─── Feed Registry ─────────────────────────────────────────────────────────────
const FEEDS = [
  // ── WZDx – no key ────────────────────────────────────────────────────────────
  {
    id: 'nmdot_wz', name: 'NM DOT Work Zones', agency: 'New Mexico DOT',
    state: 'NM', corridors: ['I-10'], dataType: 'wzdx',
    lat: 32.317, lon: -106.769,
    url: 'https://ai.blyncsy.io/wzdx/nmdot/feed',
    requiresKey: false, status: 'active',
  },
  {
    id: 'ladotd_wz', name: 'LA DOTD Work Zones', agency: 'Louisiana DOTD',
    state: 'LA', corridors: ['I-10','I-20'], dataType: 'wzdx',
    lat: 30.448, lon: -91.187,
    url: 'https://wzdx.e-dot.com/la_dot_d_feed_wzdx_v4.1.geojson',
    requiresKey: false, status: 'active',
  },
  {
    id: 'fldot_wz', name: 'FL DOT Work Zones', agency: 'Florida DOT',
    state: 'FL', corridors: ['I-10'], dataType: 'wzdx',
    lat: 30.438, lon: -84.281,
    url: 'https://us-datacloud.one.network/fdot/feed.json?app_key=c4090b04-26de-c9ee-873b2bd9a38c',
    requiresKey: false, status: 'active',
  },
  {
    id: 'mcdot_wz', name: 'Maricopa Co. Work Zones', agency: 'Maricopa County DOT',
    state: 'AZ', corridors: ['I-10'], dataType: 'wzdx',
    lat: 33.448, lon: -112.074,
    url: 'https://wzdxapi.aztech.org/construction',
    requiresKey: false, status: 'active',
  },
  // ── WZDx – key required ───────────────────────────────────────────────────────
  {
    id: 'txdot_wz', name: 'TX DOT Work Zones', agency: 'Texas DOT',
    state: 'TX', corridors: ['I-10','I-20'], dataType: 'wzdx',
    lat: 30.274, lon: -97.740,
    url: 'https://api.drivetexas.org/api/conditions.wzdx.geojson?key=',
    requiresKey: true, status: 'active',
    keyInfo: 'Register at https://api.drivetexas.org/',
  },
  // ── 511 Incident feeds – ibi511 platform, free key required ──────────────────
  {
    id: 'az511', name: 'AZ 511 Events', agency: 'Arizona DOT',
    state: 'AZ', corridors: ['I-10'], dataType: 'incident',
    lat: 33.448, lon: -112.074,
    url: 'https://www.az511.com/api/v2/get/event?format=json&key=',
    requiresKey: true, status: 'active',
    keyInfo: 'Free key at https://www.az511.com/developers/doc',
    apiPlatform: 'ibi511',
  },
  {
    id: 'la511', name: 'LA 511 Events', agency: 'Louisiana DOTD',
    state: 'LA', corridors: ['I-10','I-20'], dataType: 'incident',
    lat: 30.448, lon: -91.187,
    url: 'https://www.511la.org/api/v2/get/event?format=json&key=',
    requiresKey: true, status: 'active',
    keyInfo: 'Free key at https://www.511la.org/developers/doc',
    apiPlatform: 'ibi511',
  },
  {
    id: 'ga511', name: 'GA 511 Events', agency: 'Georgia DOT',
    state: 'GA', corridors: ['I-20'], dataType: 'incident',
    lat: 33.749, lon: -84.388,
    url: 'https://511ga.org/api/v2/get/event?format=json&key=',
    requiresKey: true, status: 'active',
    keyInfo: 'Free key at https://511ga.org/developers/doc',
    apiPlatform: 'ibi511',
  },
  // ── KML / no key ─────────────────────────────────────────────────────────────
  {
    id: 'ca_chp', name: 'CA CHP Incidents', agency: 'California Highway Patrol',
    state: 'CA', corridors: ['I-10'], dataType: 'incident',
    lat: 33.720, lon: -116.216,
    url: 'https://quickmap.dot.ca.gov/data/chp-only.kml',
    requiresKey: false, status: 'active', format: 'kml',
  },
  // ── No coverage / placeholder ─────────────────────────────────────────────────
  {
    id: 'ms_dot', name: 'MS DOT', agency: 'Mississippi DOT',
    state: 'MS', corridors: ['I-10','I-20'], dataType: 'incident',
    lat: 32.299, lon: -90.184,
    url: null, requiresKey: false, status: 'inactive',
    note: 'No public API available — check https://www.mdottraffic.com/',
  },
  {
    id: 'al_dot', name: 'ALGO Traffic', agency: 'Alabama DOT',
    state: 'AL', corridors: ['I-10','I-20'], dataType: 'incident',
    lat: 33.521, lon: -86.803,
    url: null, requiresKey: false, status: 'inactive',
    note: 'No public API — check https://algotraffic.com/',
  },
  {
    id: 'sc_dot', name: 'SC 511', agency: 'South Carolina DOT',
    state: 'SC', corridors: ['I-20'], dataType: 'incident',
    lat: 33.999, lon: -81.045,
    url: null, requiresKey: false, status: 'inactive',
    note: 'No public API — check https://www.511sc.org/',
  },
];

// ─── Cache ─────────────────────────────────────────────────────────────────────
const cache   = new Map();
const CACHE_TTL = 5 * 60 * 1000;

// ─── Helpers ──────────────────────────────────────────────────────────────────
function impactToSeverity(v) {
  if (!v) return 'UNKNOWN';
  if (v === 'all-lanes-closed') return 'MAJOR';
  if (v.includes('some-lanes') || v.includes('closed')) return 'MODERATE';
  if (v === 'all-lanes-open') return 'MINOR';
  return 'MODERATE';
}

function normalizeWzdx(data, feedId) {
  return (data.features || []).slice(0, 2000).map(f => {
    const p = f.properties || {};
    const c = p.core_details || {};
    const roads = Array.isArray(c.road_names) ? c.road_names
                : p.road_names ? [p.road_names] : [];
    return {
      type: 'Feature', geometry: f.geometry,
      properties: {
        feedId, dataType: 'wzdx', eventType: 'work-zone',
        headline: c.name || roads.join(', ') || 'Work Zone',
        description: c.description || '',
        roadway: roads[0] || '',
        direction: c.direction || p.direction || '',
        vehicleImpact: p.vehicle_impact || '',
        severity: impactToSeverity(p.vehicle_impact),
        startDate: p.start_date || '',
        endDate: p.end_date || '',
      },
    };
  });
}

function normalizeIbi511(data, feedId) {
  return (data.data || data.events || []).map(ev => {
    const pt = ev.startPoint || {};
    const lon = pt.longitude ?? pt.lon;
    const lat = pt.latitude  ?? pt.lat;
    if (lon == null || lat == null) return null;
    return {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        feedId, dataType: 'incident',
        eventType: (ev.type || 'incident').toLowerCase(),
        headline: ev.headline || ev.type || 'Event',
        description: ev.description || '',
        roadway: ev.roadway || '',
        direction: ev.direction || '',
        severity: (ev.severity || 'UNKNOWN').toUpperCase(),
        startDate: ev.startTime || '',
        endDate: ev.updateTime || '',
        lanesAffected: ev.closedLanes || 0,
        totalLanes: ev.totalLanes || 0,
      },
    };
  }).filter(Boolean);
}

function parseKml(text, feedId) {
  const features = [];
  const re = /<Placemark[^>]*>([\s\S]*?)<\/Placemark>/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    const b = m[1];
    const name  = (b.match(/<name[^>]*>([\s\S]*?)<\/name>/i)        || [])[1] || 'Incident';
    const desc  = (b.match(/<description[^>]*>([\s\S]*?)<\/description>/i) || [])[1] || '';
    const coord = (b.match(/<coordinates[^>]*>([\s\S]*?)<\/coordinates>/i) || [])[1] || '';
    const parts = coord.trim().split(',');
    const lon = parseFloat(parts[0]), lat = parseFloat(parts[1]);
    if (isNaN(lon) || isNaN(lat)) continue;
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties: {
        feedId, dataType: 'incident', eventType: 'incident',
        headline: name.replace(/<[^>]+>/g,'').trim(),
        description: desc.replace(/<[^>]+>/g,'').trim(),
        roadway: '', direction: '', severity: 'UNKNOWN',
        startDate: '', endDate: '',
      },
    });
    if (features.length >= 500) break;
  }
  return features;
}

// ─── Core feed operations ──────────────────────────────────────────────────────
async function fetchFeed(url, timeoutMs = 15000) {
  const ctrl  = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: ctrl.signal, agent: tlsAgent,
      headers: { Accept: 'application/json,application/geo+json,application/xml,text/xml,*/*' },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function checkFeed(feed) {
  const key = `chk_${feed.id}`, now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.ts < CACHE_TTL) return hit.data;

  const result = {
    id: feed.id, checked: new Date().toISOString(),
    accessible: null, requiresKey: feed.requiresKey,
    error: null, eventCount: 0, responseTimeMs: null, httpStatus: null,
  };

  if (feed.requiresKey)                  { result.error = 'API key required'; }
  else if (!feed.url || feed.status === 'inactive') { result.accessible = false; result.error = feed.note || 'No URL'; }
  else {
    try {
      const t0  = Date.now();
      const res = await fetchFeed(feed.url);
      result.responseTimeMs = Date.now() - t0;
      result.httpStatus = res.status;
      if (!res.ok) {
        result.accessible = false;
        result.error = `HTTP ${res.status}`;
      } else {
        result.accessible = true;
        const bodyTimeout = new Promise((_,r) => setTimeout(()=>r(new Error('timeout')),10000));
        if (feed.format === 'kml') {
          const text = await Promise.race([res.text(), bodyTimeout]);
          result.eventCount = (text.match(/<Placemark/gi) || []).length;
        } else {
          const data = await Promise.race([res.json(), bodyTimeout]);
          result.eventCount = feed.apiPlatform === 'ibi511'
            ? (data.data || data.events || []).length
            : (data.features || []).length;
        }
      }
    } catch (err) {
      result.accessible = false;
      result.error = err.name === 'AbortError' ? 'Timeout (>15s)' : err.message;
    }
  }

  cache.set(key, { ts: now, data: result });
  return result;
}

async function getEvents(feed) {
  const key = `evt_${feed.id}`, now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.ts < CACHE_TTL) return hit.data;

  const empty = (err) => ({ type:'FeatureCollection', features:[], error: err || null });

  if (feed.requiresKey)                  return empty('API key required');
  if (!feed.url || feed.status==='inactive') return empty(feed.note || 'No URL');

  try {
    const res = await fetchFeed(feed.url);
    if (!res.ok) return empty(`HTTP ${res.status}`);

    const bodyTimeout = new Promise((_,r) => setTimeout(()=>r(new Error('Body timeout')),10000));
    let features;

    if (feed.format === 'kml') {
      const text = await Promise.race([res.text(), bodyTimeout]);
      features = parseKml(text, feed.id);
    } else {
      const data = await Promise.race([res.json(), bodyTimeout]);
      features = feed.dataType === 'wzdx'      ? normalizeWzdx(data, feed.id)
               : feed.apiPlatform === 'ibi511' ? normalizeIbi511(data, feed.id)
               : (data.features || []).slice(0,2000);
    }

    const result = { type:'FeatureCollection', features };
    cache.set(key, { ts: now, data: result });
    return result;
  } catch (err) {
    return empty(err.name === 'AbortError' ? 'Timeout' : err.message);
  }
}

// ─── Routes ────────────────────────────────────────────────────────────────────
app.get('/api/corridors', (_req, res) => {
  res.json({
    type: 'FeatureCollection',
    features: CORRIDORS.map(c => ({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: c.coordinates },
      properties: { id: c.id, name: c.name, color: c.color,
                    description: c.description, states: c.states },
    })),
  });
});

app.get('/api/feeds', (_req, res) => {
  res.json(FEEDS.map(f => ({
    id: f.id, name: f.name, agency: f.agency,
    state: f.state, corridors: f.corridors, dataType: f.dataType,
    lat: f.lat, lon: f.lon, requiresKey: f.requiresKey,
    status: f.status, keyInfo: f.keyInfo || null, note: f.note || null,
    format: f.format || 'json',
  })));
});

app.get('/api/feeds/:id/check', async (req, res) => {
  const feed = FEEDS.find(f => f.id === req.params.id);
  if (!feed) return res.status(404).json({ error: 'Not found' });
  try { res.json(await checkFeed(feed)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/feeds/:id/events', async (req, res) => {
  const feed = FEEDS.find(f => f.id === req.params.id);
  if (!feed) return res.status(404).json({ error: 'Not found' });
  res.json(await getEvents(feed));
});

app.delete('/api/feeds/:id/cache', (req, res) => {
  cache.delete(`chk_${req.params.id}`);
  cache.delete(`evt_${req.params.id}`);
  res.json({ ok: true });
});

app.listen(PORT, () =>
  console.log(`\n  I-10/I-20 Corridor Dashboard → http://localhost:${PORT}\n`));
