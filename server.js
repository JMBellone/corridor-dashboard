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
// I-10 corridor states: CA, AZ, NM, TX, LA, MS, AL, FL
// I-20 corridor states: TX, LA, MS, AL, GA, SC
const FEEDS = [
  // ── WZDx feeds ───────────────────────────────────────────────────────────────
  {
    id: 'ncdot', name: 'NC DOT', agency: 'North Carolina DOT',
    state: 'NC', corridors: [], dataType: 'wzdx',
    lat: 35.7796, lon: -78.6382,
    url: 'https://us-datacloud.one.network/wzdx-north-carolina.json?app_key=db73336d-85c4-7d0b-258b71e36573',
    requiresKey: false, status: 'active',
  },
  {
    id: 'odot', name: 'OK DOT', agency: 'Oklahoma DOT',
    state: 'OK', corridors: [], dataType: 'wzdx',
    lat: 35.4676, lon: -97.5164,
    url: 'https://oktraffic.org/api/Geojsons/workzones?&access_token=feOPynfHRJ5sdx8tf3IN5yOsGz89TAUuzHsN3V0jo1Fg41LcpoLhIRltaTPmDngD',
    requiresKey: false, status: 'active',
  },
  {
    id: 'cdot', name: 'CO DOT', agency: 'Colorado DOT',
    state: 'CO', corridors: [], dataType: 'wzdx',
    lat: 39.7392, lon: -104.9903,
    url: 'https://data.cotrip.org/api/v1/wzdx?apiKey=',
    requiresKey: true, status: 'active',
    keyInfo: 'Register at https://dtdapps.coloradodot.info/otis/about',
  },
  {
    id: 'cdot_cwz', name: 'CO DOT (CWZ)', agency: 'Colorado DOT – Connected Work Zones',
    state: 'CO', corridors: [], dataType: 'wzdx',
    lat: 39.7800, lon: -104.8500,
    url: 'https://data.cotrip.org/api/v1/cwz?apiKey=',
    requiresKey: true, status: 'active',
    keyInfo: 'Register at https://dtdapps.coloradodot.info/otis/about',
  },
  {
    id: 'udot', name: 'UT DOT', agency: 'Utah DOT',
    state: 'UT', corridors: [], dataType: 'wzdx',
    lat: 40.7608, lon: -111.8910,
    url: 'https://udottraffic.utah.gov/wzdx/udot/v40/data',
    requiresKey: false, status: 'active',
  },
  {
    id: 'idot', name: 'Iowa DOT', agency: 'Iowa DOT',
    state: 'IA', corridors: [], dataType: 'wzdx',
    lat: 41.5868, lon: -93.6250,
    url: 'https://iowa-atms.cloud-q-free.com/api/rest/dataprism/wzdx/wzdxfeed',
    requiresKey: false, status: 'active',
  },
  {
    id: 'nps', name: 'Natl Park Service', agency: 'National Park Service',
    state: 'US', corridors: ['I-10', 'I-20'], dataType: 'wzdx',
    lat: 38.8977, lon: -77.0366,
    url: 'https://developer.nps.gov/api/v1/roadevents?type=workzone&api_key=',
    requiresKey: true, status: 'active',
    keyInfo: 'Register at https://www.nps.gov/subjects/developer/get-started.htm',
  },
  {
    id: 'fldot', name: 'FL DOT', agency: 'Florida DOT',
    state: 'FL', corridors: ['I-10'], dataType: 'wzdx',
    lat: 30.3322, lon: -81.6557,
    url: 'https://us-datacloud.one.network/fdot/feed.json?app_key=c4090b04-26de-c9ee-873b2bd9a38c',
    requiresKey: false, status: 'active',
  },
  {
    id: 'mndot', name: 'MN DOT', agency: 'Minnesota DOT',
    state: 'MN', corridors: [], dataType: 'wzdx',
    lat: 44.9537, lon: -93.0900,
    url: 'https://mn.carsprogram.org/carsapi_v1/api/wzdx',
    requiresKey: false, status: 'active',
  },
  {
    id: 'mtc', name: 'CA MTC (Bay Area)', agency: 'Metropolitan Transportation Commission',
    state: 'CA', corridors: ['I-10'], dataType: 'wzdx',
    lat: 37.7749, lon: -122.4194,
    url: 'https://api.511.org/traffic/wzdx?api_key=',
    requiresKey: true, status: 'active',
    keyInfo: 'Register at https://511.org/open-data/token',
  },
  {
    id: 'mdot_md', name: 'MD DOT', agency: 'Maryland DOT',
    state: 'MD', corridors: [], dataType: 'wzdx',
    lat: 38.9784, lon: -76.4922,
    url: 'https://filter.ritis.org/wzdx_v4.1/mdot.geojson',
    requiresKey: false, status: 'active',
  },
  {
    id: 'modot', name: 'MO DOT', agency: 'Missouri DOT',
    state: 'MO', corridors: [], dataType: 'wzdx',
    lat: 38.5767, lon: -92.1735,
    url: 'https://traveler.modot.org/timconfig/feed/desktop/mo_wzdx.json',
    requiresKey: false, status: 'active',
  },
  {
    id: 'mcdot', name: 'Maricopa Co. DOT', agency: 'Maricopa County DOT',
    state: 'AZ', corridors: ['I-10'], dataType: 'wzdx',
    lat: 33.4484, lon: -112.0740,
    url: 'https://wzdxapi.aztech.org/construction',
    requiresKey: false, status: 'active',
  },
  {
    id: 'wisdot', name: 'WI DOT', agency: 'Wisconsin DOT',
    state: 'WI', corridors: [], dataType: 'wzdx',
    lat: 43.0731, lon: -89.4012,
    url: 'https://511wi.gov/api/wzdx',
    requiresKey: false, status: 'active',
  },
  {
    id: 'vdot', name: 'VA DOT', agency: 'Virginia DOT',
    state: 'VA', corridors: [], dataType: 'wzdx',
    lat: 37.5407, lon: -77.4360,
    url: 'https://data.511-atis-ttrip-prod.iteriscloud.com/smarterRoads/workzone/workZoneJSON/current/workZone.json',
    requiresKey: true, status: 'active',
    keyInfo: 'Contact Virginia DOT ITS Division at vitrishelp@vdot.virginia.gov',
  },
  {
    id: 'nmdot', name: 'NM DOT', agency: 'New Mexico DOT',
    state: 'NM', corridors: ['I-10'], dataType: 'wzdx',
    lat: 35.6870, lon: -105.9378,
    url: 'https://ai.blyncsy.io/wzdx/nmdot/feed',
    requiresKey: false, status: 'active',
  },
  {
    id: 'hidot', name: 'HI DOT', agency: 'Hawaii DOT',
    state: 'HI', corridors: [], dataType: 'wzdx',
    lat: 21.3069, lon: -157.8583,
    url: 'https://ai.blyncsy.io/wzdx/hidot/feed',
    requiresKey: false, status: 'active',
  },
  {
    id: 'nysdot', name: 'NY DOT', agency: 'New York State DOT',
    state: 'NY', corridors: [], dataType: 'wzdx',
    lat: 42.6526, lon: -73.7562,
    url: 'https://511ny.org/api/wzdx',
    requiresKey: false, status: 'active',
  },
  {
    id: 'ptc', name: 'PA Turnpike', agency: 'Pennsylvania Turnpike Commission',
    state: 'PA', corridors: [], dataType: 'wzdx',
    lat: 40.2732, lon: -76.8867,
    url: 'https://atms.paturnpike.com/api/WZDxWorkZoneFeed',
    requiresKey: true, status: 'active',
    keyInfo: 'Contact Pennsylvania Turnpike Commission at opendata@paturnpike.com',
  },
  {
    id: 'txdot', name: 'TX DOT', agency: 'Texas DOT',
    state: 'TX', corridors: ['I-10', 'I-20'], dataType: 'wzdx',
    lat: 30.2747, lon: -97.7400,
    url: 'https://api.drivetexas.org/api/conditions.wzdx.geojson?key=',
    requiresKey: true, status: 'active',
    keyInfo: 'Register at https://api.drivetexas.org/',
  },
  {
    id: 'wsdot', name: 'WA DOT', agency: 'Washington State DOT',
    state: 'WA', corridors: [], dataType: 'wzdx',
    lat: 47.0379, lon: -122.9007,
    url: 'https://wzdx.wsdot.wa.gov/api/v4/WorkZoneFeed',
    requiresKey: false, status: 'active',
  },
  {
    id: 'stcharlesco', name: 'St. Charles Co.', agency: 'St. Charles County (MO)',
    state: 'MO', corridors: [], dataType: 'wzdx',
    lat: 38.7882, lon: -90.4974,
    url: 'https://scc.ridsi-dash.com:5000/wzdx.geojson',
    requiresKey: false, status: 'active',
  },
  {
    id: 'njdot', name: 'NJ DOT (NJIT)', agency: 'NJ Smart Work Zones (NJIT)',
    state: 'NJ', corridors: [], dataType: 'wzdx',
    lat: 40.7282, lon: -74.1776,
    url: 'https://smartworkzones.njit.edu/nj/wzdx',
    requiresKey: false, status: 'active',
  },
  {
    id: 'kytc', name: 'KY Transp. Cabinet', agency: 'Kentucky Transportation Cabinet',
    state: 'KY', corridors: [], dataType: 'wzdx',
    lat: 38.2527, lon: -85.7585,
    url: 'https://storage.googleapis.com/kytc-its-2020-openrecords/public/feeds/WZDx/kytc_wzdx_v4.1.geojson',
    requiresKey: false, status: 'active',
  },
  {
    id: 'kdot', name: 'KS DOT', agency: 'Kansas DOT',
    state: 'KS', corridors: [], dataType: 'wzdx',
    lat: 39.0473, lon: -95.6752,
    url: 'https://ks.carsprogram.org/carsapi_v1/api/wzdx',
    requiresKey: false, status: 'active',
  },
  {
    id: 'austin', name: 'City of Austin', agency: 'City of Austin TX',
    state: 'TX', corridors: ['I-10', 'I-20'], dataType: 'wzdx',
    lat: 30.2200, lon: -97.8200,
    url: 'https://data.austintexas.gov/download/d9mm-cjw9',
    requiresKey: false, status: 'active',
  },
  {
    id: 'iltollway', name: 'IL Tollway', agency: 'Illinois Tollway',
    state: 'IL', corridors: [], dataType: 'wzdx',
    lat: 41.8781, lon: -87.6298,
    url: 'https://tims2go.tollway.state.il.us/wzdx/v4.2',
    requiresKey: true, status: 'active',
    keyInfo: 'Contact Illinois Tollway at opendata@illinoistollway.com',
  },
  {
    id: 'ohiodot', name: 'OH DOT', agency: 'Ohio DOT',
    state: 'OH', corridors: [], dataType: 'wzdx',
    lat: 39.9612, lon: -82.9988,
    url: 'https://publicapi.ohgo.com/api/work-zones/wzdx/4.2',
    requiresKey: true, status: 'active',
    keyInfo: 'Register at https://publicapi.ohgo.com/',
  },
  {
    id: 'dedot', name: 'DE DOT', agency: 'Delaware DOT',
    state: 'DE', corridors: [], dataType: 'wzdx',
    lat: 39.1582, lon: -75.5244,
    url: 'https://wzdx.e-dot.com/del_dot_feed_wzdx_v4.1.geojson',
    requiresKey: false, status: 'active',
  },
  {
    id: 'ladotd', name: 'LA DOTD', agency: 'Louisiana DOTD',
    state: 'LA', corridors: ['I-10', 'I-20'], dataType: 'wzdx',
    lat: 30.4515, lon: -91.1871,
    url: 'https://wzdx.e-dot.com/la_dot_d_feed_wzdx_v4.1.geojson',
    requiresKey: false, status: 'active',
  },
  {
    id: 'iddot', name: 'ID DOT', agency: 'Idaho DOT',
    state: 'ID', corridors: [], dataType: 'wzdx',
    lat: 43.6150, lon: -116.2023,
    url: 'https://511.idaho.gov/api/wzdx',
    requiresKey: false, status: 'active',
  },
  {
    id: 'indot', name: 'IN DOT', agency: 'Indiana DOT',
    state: 'IN', corridors: [], dataType: 'wzdx',
    lat: 39.7684, lon: -86.1581,
    url: 'https://in.carsprogram.org/carsapi_v1/api/wzdx',
    requiresKey: false, status: 'active',
  },
  {
    id: 'mdot_mi', name: 'MI DOT', agency: 'Michigan DOT',
    state: 'MI', corridors: [], dataType: 'wzdx',
    lat: 42.3314, lon: -83.0458,
    url: 'https://mdotridedata.state.mi.us/api/v1/organization/michigan_department_of_transportation/dataset/work_zone_information/query?limit=200&_format=json',
    requiresKey: true, status: 'active',
    keyInfo: 'Contact Michigan DOT at MDOT-OpenData@michigan.gov',
  },
  {
    id: 'massdot_cwz', name: 'MA DOT (CWZ)', agency: 'Massachusetts DOT – Smart Work Zones',
    state: 'MA', corridors: [], dataType: 'wzdx',
    lat: 42.3601, lon: -71.0589,
    url: 'https://api.massdot-swzm.com/api/v1/cwz/work-zone-feed',
    requiresKey: true, status: 'active',
    keyInfo: 'Contact MassDOT at WZDxSupport@dot.gov',
  },
  {
    id: 'pbs', name: 'PurposeBuilt Systems', agency: 'PurposeBuilt Systems LLC',
    state: 'US', corridors: ['I-10', 'I-20'], dataType: 'wzdx',
    lat: 38.9072, lon: -77.0369,
    url: 'https://us-central1-digital-traffic-control-f1cc2.cloudfunctions.net/getWZDxFeed',
    requiresKey: false, status: 'active',
  },
  // ── Incident feeds ────────────────────────────────────────────────────────────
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
    state: 'LA', corridors: ['I-10', 'I-20'], dataType: 'incident',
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
    state: 'MS', corridors: ['I-10', 'I-20'], dataType: 'incident',
    lat: 32.299, lon: -90.184,
    url: null, requiresKey: false, status: 'inactive',
    note: 'No public API available — check https://www.mdottraffic.com/',
  },
  {
    id: 'al_dot', name: 'ALGO Traffic', agency: 'Alabama DOT',
    state: 'AL', corridors: ['I-10', 'I-20'], dataType: 'incident',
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
    dataStale: false, timeliness: null, publisher: null,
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
          if (feed.dataType === 'wzdx') {
            const fi = data.road_event_feed_info || data.feed_info;
            result.publisher = fi?.publisher || null;
            if (fi?.update_date) {
              const ud = new Date(fi.update_date);
              if (!isNaN(ud)) {
                const ageMin = Math.round((Date.now() - ud.getTime()) / 60000);
                result.timeliness = { updateDate: fi.update_date, ageMin };
                if (ageMin > 60 * 24 * 60) result.dataStale = true;
              }
            }
          }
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

// ─── National Bridge Inventory ─────────────────────────────────────────────────
const BRIDGE_CACHE_TTL = 60 * 60 * 1000;
const NBI_BASE   = 'https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services/NTAD_National_Bridge_Inventory/FeatureServer/0/query';
const NBI_FIELDS = 'BRIDGE_CONDITION,LATDD,LONGDD,STATE_CODE_001,LOCATION_009,YEAR_BUILT_027,FEATURES_DESC_006A,FACILITY_CARRIED_007';
const FIPS_STATES = {
  '01':'AL','04':'AZ','06':'CA','12':'FL','13':'GA',
  '22':'LA','28':'MS','35':'NM','45':'SC','48':'TX',
};

async function fetchNbiRoute(routeNum) {
  const features = [];
  let offset = 0;
  while (true) {
    const params = new URLSearchParams({
      where: `ROUTE_PREFIX_005B='1' AND ROUTE_NUMBER_005D='${routeNum}'`,
      outFields: NBI_FIELDS,
      resultOffset: offset,
      resultRecordCount: 2000,
      f: 'json',
    });
    const ctrl  = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    let data;
    try {
      const res = await fetch(`${NBI_BASE}?${params}`, { agent: tlsAgent, signal: ctrl.signal });
      if (!res.ok) break;
      data = await res.json();
    } finally {
      clearTimeout(timer);
    }
    const batch = data?.features || [];
    if (!batch.length) break;
    features.push(...batch);
    if (!data.exceededTransferLimit) break;
    offset += 2000;
  }
  return features;
}

function makeBridgeFeature(attrs, corridor) {
  if (!attrs.LATDD || !attrs.LONGDD) return null;
  const fips = String(attrs.STATE_CODE_001 || '').padStart(2, '0');
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [attrs.LONGDD, attrs.LATDD] },
    properties: {
      corridor,
      cond:    attrs.BRIDGE_CONDITION || '?',
      state:   FIPS_STATES[fips] || fips,
      loc:     (attrs.LOCATION_009 || '').trim(),
      yr:      attrs.YEAR_BUILT_027 || null,
      desc:    (attrs.FEATURES_DESC_006A || '').trim(),
      carried: (attrs.FACILITY_CARRIED_007 || '').trim(),
    },
  };
}

async function getBridges() {
  const key = 'bridges_v1';
  const hit = cache.get(key);
  if (hit && Date.now() - hit.ts < BRIDGE_CACHE_TTL) return hit.data;

  const [i10raw, i20raw] = await Promise.all([
    fetchNbiRoute('00010'),
    fetchNbiRoute('00020'),
  ]);

  const features = [
    ...i10raw.map(f => makeBridgeFeature(f.attributes, 'I-10')),
    ...i20raw.map(f => makeBridgeFeature(f.attributes, 'I-20')),
  ].filter(Boolean);

  const result = { type: 'FeatureCollection', features };
  cache.set(key, { ts: Date.now(), data: result });
  return result;
}

app.get('/api/bridges', async (_req, res) => {
  try {
    res.json(await getBridges());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.listen(PORT, () =>
  console.log(`\n  I-10/I-20 Corridor Dashboard → http://localhost:${PORT}\n`));
