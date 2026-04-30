'use strict';

// ── State ─────────────────────────────────────────────────────────────────────
const state = {
  feeds:    [],
  results:  {},   // feedId → check result
  events:   {},   // feedId → GeoJSON FeatureCollection
  layers:   {},   // feedId → Leaflet GeoJSON layer
  corridors: [],  // corridor GeoJSON features
  corrLayers: {}, // corridorId → Leaflet polyline
  selected: null,
  checkingSet: new Set(),
  filters: { corridor: 'all', dataType: '', state: '' },
  bridges: null,       // GeoJSON FeatureCollection (null = not yet loaded)
  bridgeLayer: null,   // Leaflet layer
  bridgeVisible: false,
};

// ── State Choropleth ──────────────────────────────────────────────────────────
const STATE_ABBREVS = {
  Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA',
  Colorado: 'CO', Connecticut: 'CT', Delaware: 'DE', Florida: 'FL', Georgia: 'GA',
  Hawaii: 'HI', Idaho: 'ID', Illinois: 'IL', Indiana: 'IN', Iowa: 'IA',
  Kansas: 'KS', Kentucky: 'KY', Louisiana: 'LA', Maine: 'ME', Maryland: 'MD',
  Massachusetts: 'MA', Michigan: 'MI', Minnesota: 'MN', Mississippi: 'MS', Missouri: 'MO',
  Montana: 'MT', Nebraska: 'NE', Nevada: 'NV', 'New Hampshire': 'NH', 'New Jersey': 'NJ',
  'New Mexico': 'NM', 'New York': 'NY', 'North Carolina': 'NC', 'North Dakota': 'ND',
  Ohio: 'OH', Oklahoma: 'OK', Oregon: 'OR', Pennsylvania: 'PA', 'Rhode Island': 'RI',
  'South Carolina': 'SC', 'South Dakota': 'SD', Tennessee: 'TN', Texas: 'TX', Utah: 'UT',
  Vermont: 'VT', Virginia: 'VA', Washington: 'WA', 'West Virginia': 'WV',
  Wisconsin: 'WI', Wyoming: 'WY',
};

let stateGeojsonData = null;
let stateLayer = null;

async function initStateChoropleth() {
  try {
    const r = await fetch('https://cdn.jsdelivr.net/gh/PublicaMundi/MappingAPI@master/data/geojson/us-states.json');
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    stateGeojsonData = await r.json();
    stateLayer = L.geoJSON(stateGeojsonData, {
      pane: 'statePane',
      style: feature => stateStyle(STATE_ABBREVS[feature.properties.name] || ''),
      onEachFeature: (feature, layer) => {
        const abbrev = STATE_ABBREVS[feature.properties.name] || '';
        const hasFeeds = abbrev && state.feeds.some(f => f.state === abbrev && f.dataType === 'wzdx');
        if (hasFeeds) {
          layer.bindTooltip(() => buildStateTooltip(abbrev), { sticky: true, opacity: 0.92 });
          layer.on('click', () => stateClick(abbrev));
        }
      },
    }).addTo(map);
  } catch (e) {
    console.warn('State choropleth unavailable:', e.message);
  }
}

function updateStateChoropleth() {
  if (!stateLayer) return;
  stateLayer.eachLayer(layer => {
    const abbrev = STATE_ABBREVS[layer.feature.properties.name] || '';
    layer.setStyle(stateStyle(abbrev));
  });
}

function stateStatus(abbrev) {
  if (!abbrev) return 'none';
  const feeds = state.feeds.filter(f => f.state === abbrev && f.dataType === 'wzdx');
  if (!feeds.length) return 'none';
  const statuses = feeds.map(f => {
    if (f.status === 'inactive') return 'inactive';
    const r = state.results[f.id];
    if (!r) return 'pending';
    if (r.requiresKey) return 'key';
    if (r.accessible) return 'active';
    return 'inactive';
  });
  if (statuses.includes('active'))  return 'active';
  if (statuses.includes('pending')) return 'pending';
  if (statuses.includes('key'))     return 'key';
  return 'inactive';
}

function stateStyle(abbrev) {
  const s = stateStatus(abbrev);
  const base = { weight: 1, opacity: 0.6 };
  if (s === 'active')   return { ...base, color: '#22c55e', fillColor: '#22c55e', fillOpacity: 0.15 };
  if (s === 'key')      return { ...base, color: '#6366f1', fillColor: '#6366f1', fillOpacity: 0.15 };
  if (s === 'inactive') return { ...base, color: '#475569', fillColor: '#475569', fillOpacity: 0.15 };
  if (s === 'pending')  return { weight: 0.5, opacity: 0.3, color: '#94a3b8', fillColor: '#94a3b8', fillOpacity: 0.06 };
  return { weight: 0.5, opacity: 0.2, color: '#334155', fillColor: 'transparent', fillOpacity: 0 };
}

function buildStateTooltip(abbrev) {
  const feeds = state.feeds.filter(f => f.state === abbrev && f.dataType === 'wzdx');
  if (!feeds.length) return '';
  const s = stateStatus(abbrev);
  const label = { active: '✓ Active', key: '🔑 Key Required', inactive: '✕ Inactive / Error', pending: 'Checking…' }[s] || '';
  const names = feeds.map(f => f.name).join(', ');
  return `<b>${abbrev}</b> — ${label}<br><span style="font-size:11px;color:#94a3b8">${escHtml(names)}</span>`;
}

function stateClick(abbrev) {
  const feeds = state.feeds.filter(f => f.state === abbrev && f.dataType === 'wzdx');
  if (!feeds.length) return;
  const best = feeds.find(f => state.results[f.id]?.accessible)
             || feeds.find(f => state.results[f.id]?.requiresKey)
             || feeds[0];
  selectFeed(best.id);
  if (state.results[best.id]?.accessible) loadFeedEvents(best.id).then(() => {
    showFeedDetail(best, state.results[best.id]);
  });
}

// ── Map ───────────────────────────────────────────────────────────────────────
let map;

function initMap() {
  map = L.map('map', { center: [31.5, -95], zoom: 5, zoomControl: true });

  map.createPane('statePane');
  map.getPane('statePane').style.zIndex = 350;

  map.createPane('bridgePane');
  map.getPane('bridgePane').style.zIndex = 375;

  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> © <a href="https://carto.com/">CARTO</a>',
    subdomains: 'abcd', maxZoom: 19,
  }).addTo(map);
}

// ── Corridors ─────────────────────────────────────────────────────────────────
async function loadCorridors() {
  const res  = await fetch('/api/corridors');
  const data = await res.json();
  state.corridors = data.features || [];

  for (const f of state.corridors) {
    const { id, color } = f.properties;
    const layer = L.geoJSON(f, {
      style: { color, weight: 4, opacity: 0.55, dashArray: null },
    });
    layer.bindTooltip(f.properties.name, { permanent: false, sticky: true });
    layer.addTo(map);
    state.corrLayers[id] = layer;
  }
}

// ── Event styling ─────────────────────────────────────────────────────────────
const IMPACT_COLORS = {
  'all-lanes-closed': '#ef4444', 'some-lanes-closed': '#f97316',
  'some-lanes-closed-merge-left': '#f97316', 'some-lanes-closed-merge-right': '#f97316',
  'lanes-open-shift-left': '#eab308', 'lanes-open-shift-right': '#eab308',
  'alternating-one-way': '#eab308', 'all-lanes-open': '#22c55e', 'unknown': '#64748b',
};

function eventColor(props) {
  if (props.dataType === 'wzdx') {
    return IMPACT_COLORS[props.vehicleImpact] || '#f97316';
  }
  const s = (props.severity || '').toUpperCase();
  if (s === 'MAJOR')    return '#ef4444';
  if (s === 'MODERATE') return '#f97316';
  if (s === 'MINOR')    return '#eab308';
  return '#94a3b8';
}

function eventStyle(feature) {
  const c = eventColor(feature.properties);
  return { color: c, fillColor: c, weight: 3, opacity: 0.85, fillOpacity: 0.7 };
}

// ── Event layers ──────────────────────────────────────────────────────────────
function addEventLayer(feedId, geojson) {
  if (state.layers[feedId]) {
    map.removeLayer(state.layers[feedId]);
  }
  if (!geojson.features?.length) return;

  const layer = L.geoJSON(geojson, {
    style: eventStyle,
    pointToLayer: (_f, latlng) => L.circleMarker(latlng, { radius: 6 }),
    onEachFeature: (feature, lyr) => {
      lyr.bindPopup(() => buildPopup(feature), { maxWidth: 280 });
      lyr.on('mouseover', function () { this.setStyle({ weight: 5, opacity: 1 }); this.bringToFront(); });
      lyr.on('mouseout',  function () { layer.resetStyle(this); });
      lyr.on('click',     () => showEventDetail(feature));
    },
  }).addTo(map);

  state.layers[feedId] = layer;
  applyLayerVisibility(feedId);
}

function applyLayerVisibility(feedId) {
  const layer = state.layers[feedId];
  if (!layer) return;
  const feed = state.feeds.find(f => f.id === feedId);
  if (!feed) return;

  const { corridor, dataType, state: stateFilter } = state.filters;
  let visible = true;

  if (corridor !== 'all' && !feed.corridors.includes(corridor)) visible = false;
  if (dataType && feed.dataType !== dataType) visible = false;
  if (stateFilter && feed.state !== stateFilter) visible = false;

  if (visible) { if (!map.hasLayer(layer)) layer.addTo(map); }
  else         { if (map.hasLayer(layer))  map.removeLayer(layer); }
}

function applyAllFilters() {
  for (const feedId of Object.keys(state.layers)) {
    applyLayerVisibility(feedId);
  }

  // Corridor line visibility
  const { corridor } = state.filters;
  for (const [id, layer] of Object.entries(state.corrLayers)) {
    if (corridor === 'all' || corridor === id) {
      if (!map.hasLayer(layer)) layer.addTo(map);
    } else {
      if (map.hasLayer(layer)) map.removeLayer(layer);
    }
  }

  rebuildBridgeLayer();
}

// ── Bridge Layer ──────────────────────────────────────────────────────────────
function bridgeColor(cond) {
  if (cond === 'G') return '#22c55e';
  if (cond === 'F') return '#f97316';
  if (cond === 'P') return '#ef4444';
  return '#94a3b8';
}

function rebuildBridgeLayer() {
  if (state.bridgeLayer) {
    map.removeLayer(state.bridgeLayer);
    state.bridgeLayer = null;
  }
  if (!state.bridges || !state.bridgeVisible) return;

  const { corridor } = state.filters;
  const features = state.bridges.features.filter(f =>
    corridor === 'all' || f.properties.corridor === corridor
  );
  if (!features.length) return;

  state.bridgeLayer = L.geoJSON({ type: 'FeatureCollection', features }, {
    pane: 'bridgePane',
    pointToLayer: (f, latlng) => {
      const c = bridgeColor(f.properties.cond);
      return L.circleMarker(latlng, { radius: 4, color: c, fillColor: c, weight: 1, opacity: 0.9, fillOpacity: 0.8 });
    },
    onEachFeature: (feature, lyr) => {
      lyr.on('click', () => showBridgeDetail(feature));
    },
  }).addTo(map);
}

async function loadBridges() {
  if (state.bridges) return;
  const res = await fetch('/api/bridges');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  state.bridges = await res.json();
}

async function toggleBridges() {
  const btn = document.getElementById('btn-bridges');
  if (!state.bridgeVisible) {
    state.bridgeVisible = true;
    btn.classList.add('active');
    if (!state.bridges) {
      btn.textContent = '⌛ Loading…';
      btn.disabled = true;
      try {
        await loadBridges();
      } catch (_) {
        state.bridgeVisible = false;
        btn.classList.remove('active');
        btn.textContent = '🌉 Bridges (NBI)';
        btn.disabled = false;
        return;
      }
      btn.textContent = '🌉 Bridges (NBI)';
      btn.disabled = false;
    }
    document.getElementById('bridge-legend').hidden = false;
    rebuildBridgeLayer();
  } else {
    state.bridgeVisible = false;
    btn.classList.remove('active');
    document.getElementById('bridge-legend').hidden = true;
    if (state.bridgeLayer) {
      map.removeLayer(state.bridgeLayer);
      state.bridgeLayer = null;
    }
  }
}

function showBridgeDetail(feature) {
  const p = feature.properties;
  const condLabel = { G: 'Good', F: 'Fair', P: 'Poor' }[p.cond] || 'Unknown';
  const condStyle = {
    G: 'background:rgba(34,197,94,.15);color:#4ade80;border-color:rgba(34,197,94,.3)',
    F: 'background:rgba(234,179,8,.15);color:#fbbf24;border-color:rgba(234,179,8,.3)',
    P: 'background:rgba(239,68,68,.15);color:#f87171;border-color:rgba(239,68,68,.3)',
  }[p.cond] || 'background:var(--bg3);color:var(--tx2);border-color:var(--bg4)';

  let rows = '';
  rows += kv('Condition', condLabel);
  rows += kv('Corridor', p.corridor);
  if (p.state)   rows += kv('State', p.state);
  if (p.loc)     rows += kv('Location', p.loc);
  if (p.yr)      rows += kv('Year Built', p.yr);
  if (p.carried) rows += kv('Carries', p.carried);
  if (p.desc)    rows += kv('Crosses', p.desc);

  document.getElementById('panel-body').innerHTML = `
    <div class="dp-header">
      <div class="dp-title">${escHtml(p.loc || 'Bridge')}</div>
      <div class="dp-sub">National Bridge Inventory · FHWA 2023</div>
      <div class="dp-badges">
        <span class="dp-badge" style="background:var(--bg3);color:var(--tx2);border-color:var(--bg4)">${escHtml(p.state || '?')}</span>
        <span class="dp-badge" style="background:var(--bg3);color:var(--tx2);border-color:var(--bg4)">${escHtml(p.corridor)}</span>
        <span class="dp-badge" style="${condStyle}">${escHtml(condLabel)}</span>
      </div>
    </div>
    <div class="dp-section"><div class="dp-section-title">Bridge Details</div>${rows}</div>`;
  document.getElementById('detail-panel').classList.remove('panel-hidden');
}

// ── Layer show/hide ───────────────────────────────────────────────────────────
function showFeedLayer(feedId) {
  const layer = state.layers[feedId];
  if (layer && !map.hasLayer(layer)) layer.addTo(map);
}

function hideFeedLayer(feedId) {
  const layer = state.layers[feedId];
  if (layer && map.hasLayer(layer)) map.removeLayer(layer);
}

function isFeedLayerVisible(feedId) {
  const layer = state.layers[feedId];
  return !!(layer && map.hasLayer(layer));
}

async function loadFeedEvents(feedId) {
  const feed = state.feeds.find(f => f.id === feedId);
  if (!feed || feed.requiresKey || feed.status === 'inactive') return;
  if (state.events[feedId]) {
    showFeedLayer(feedId);
    renderFeedList();
    return;
  }
  try {
    const res  = await fetch(`/api/feeds/${feedId}/events`);
    const data = await res.json();
    state.events[feedId] = data;
    addEventLayer(feedId, data);
    renderFeedList();
    updateNavChips();
  } catch (_) {}
}

// ── Popups ────────────────────────────────────────────────────────────────────
function buildPopup(feature) {
  const p = feature.properties;
  const typeLabel = p.dataType === 'wzdx' ? 'Work Zone' : (p.eventType || 'Incident');
  const color = eventColor(p);
  const fmt = d => d ? new Date(d).toLocaleString('en-US', { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' }) : '?';
  return `
    <div>
      <div class="popup-title">${escHtml(p.headline || 'Event')}</div>
      <div class="popup-row" style="color:${color};font-weight:600;margin-bottom:4px">${escHtml(typeLabel)}</div>
      ${p.roadway ? `<div class="popup-row"><b>${escHtml(p.roadway)}</b>${p.direction ? ' · ' + escHtml(p.direction) : ''}</div>` : ''}
      ${p.severity && p.severity !== 'UNKNOWN' ? `<div class="popup-row">Severity: <b>${escHtml(p.severity)}</b></div>` : ''}
      ${p.startDate ? `<div class="popup-row" style="font-size:10px;color:#64748b;margin-top:3px">${fmt(p.startDate)}</div>` : ''}
    </div>`;
}

// ── Detail Panel ──────────────────────────────────────────────────────────────
function showEventDetail(feature) {
  const p = feature.properties;
  const color = eventColor(p);
  const feed = state.feeds.find(f => f.id === p.feedId);
  const fmt = d => d ? new Date(d).toLocaleString('en-US', { month:'short', day:'numeric', year:'numeric', hour:'2-digit', minute:'2-digit' }) : '—';

  const sevBadge = ({
    MAJOR:    'badge-sev-major',
    MODERATE: 'badge-sev-moderate',
    MINOR:    'badge-sev-minor',
  }[p.severity] || 'badge-sev-unknown');

  const typeBadge = p.dataType === 'wzdx' ? 'badge-type-wz' : 'badge-type-incident';
  const typeLabel = p.dataType === 'wzdx' ? 'Work Zone' : (p.eventType || 'Incident');

  let rows = '';
  if (p.roadway)   rows += kv('Road', p.roadway);
  if (p.direction) rows += kv('Direction', p.direction);
  if (p.vehicleImpact) rows += kv('Impact', p.vehicleImpact.replace(/-/g,' '));
  if (p.lanesAffected) rows += kv('Lanes Affected', `${p.lanesAffected} of ${p.totalLanes || '?'}`);
  if (p.startDate) rows += kv('Start', fmt(p.startDate));
  if (p.endDate)   rows += kv('Updated', fmt(p.endDate));
  if (feed)        rows += kv('Source', feed.name);

  const descBlock = p.description
    ? `<div class="dp-section"><div class="dp-section-title">Description</div><div class="dp-desc">${escHtml(p.description.slice(0,400))}${p.description.length>400?'…':''}</div></div>`
    : '';

  document.getElementById('panel-body').innerHTML = `
    <div class="dp-header">
      <div class="dp-title">${escHtml(p.headline || 'Event')}</div>
      <div class="dp-sub" style="color:${color}">${escHtml(typeLabel)}</div>
      <div class="dp-badges">
        <span class="dp-badge ${typeBadge}">${escHtml(typeLabel)}</span>
        ${p.severity !== 'UNKNOWN' ? `<span class="dp-badge ${sevBadge}">${escHtml(p.severity)}</span>` : ''}
        ${feed ? feed.corridors.map(c => `<span class="dp-badge" style="background:var(--bg3);color:var(--tx2);border-color:var(--bg4)">${c}</span>`).join('') : ''}
      </div>
    </div>
    ${rows ? `<div class="dp-section"><div class="dp-section-title">Details</div>${rows}</div>` : ''}
    ${descBlock}`;

  document.getElementById('detail-panel').classList.remove('panel-hidden');
}

function showFeedDetail(feed, result) {
  const isWzdx     = feed.dataType === 'wzdx';
  const accessible = result?.accessible === true;
  const layerVis   = isFeedLayerVisible(feed.id);
  const evCount    = state.events[feed.id]?.features?.length ?? result?.eventCount ?? 0;

  // Status badge
  let statusBadge = '';
  if (!result) {
    statusBadge = '<span class="dp-badge" style="background:var(--bg3);color:var(--tx2)">Checking…</span>';
  } else if (feed.status === 'inactive') {
    statusBadge = '<span class="dp-badge badge-dp-inactive">No API</span>';
  } else if (result.dataStale) {
    statusBadge = '<span class="dp-badge badge-dp-inactive">⚠ Stale</span>';
  } else if (result.requiresKey) {
    statusBadge = '<span class="dp-badge badge-dp-key">🔑 Key Required</span>';
  } else if (!result.accessible) {
    statusBadge = '<span class="dp-badge badge-dp-error">✕ Unreachable</span>';
  } else {
    statusBadge = '<span class="dp-badge badge-dp-active">✓ Active</span>';
  }

  // Alert blocks
  let alertBlock = '';
  if (result?.requiresKey && feed.keyInfo) {
    alertBlock = `<div class="dp-key-info">🔑 ${escHtml(feed.keyInfo)}</div>`;
  } else if (feed.note) {
    alertBlock = `<div class="dp-note">ℹ️ ${escHtml(feed.note)}</div>`;
  } else if (result?.error && !result.requiresKey) {
    alertBlock = `<div class="dp-note">⚠ ${escHtml(result.error)}</div>`;
  }

  // Quality metrics rows
  let rows = '';
  rows += kv('Data Type', isWzdx ? 'WZDx Work Zones' : feed.format === 'kml' ? 'KML Incidents' : 'Incident Alerts');
  if (feed.corridors.length) rows += kv('Corridors', feed.corridors.join(', '));
  if (accessible) {
    rows += kv('Events', evCount.toLocaleString());
    if (result.timeliness) {
      const age = formatAge(result.timeliness.ageMin);
      rows += kv('Last Updated', age + ' ago' + (result.dataStale ? ' ⚠' : ''));
    }
    if (result.publisher) rows += kv('Publisher', result.publisher);
    if (result.responseTimeMs) rows += kv('Response Time', result.responseTimeMs + ' ms');
  }
  if (result?.checked) {
    rows += kv('Last Checked', formatAge(Math.round((Date.now() - new Date(result.checked)) / 60000)) + ' ago');
  }

  // Toggle button (WZDx accessible feeds only)
  let toggleBlock = '';
  if (accessible && isWzdx) {
    const loaded   = !!state.events[feed.id];
    const btnLabel = layerVis
      ? '✕ Hide Work Zones from Map'
      : `📍 ${loaded ? 'Show' : 'Load & Show'} Work Zones (${evCount.toLocaleString()})`;
    toggleBlock = `
      <div class="dp-section">
        <div class="dp-section-title">Map Layer</div>
        <button id="btn-toggle-wz" class="btn-toggle-wz${layerVis ? ' active' : ''}" data-feed-id="${feed.id}">${btnLabel}</button>
      </div>`;
  }

  const pills = feed.corridors.map(c =>
    `<span class="dp-badge" style="background:var(--bg3);color:var(--tx2);border-color:var(--bg4)">${c}</span>`).join('');

  document.getElementById('panel-body').innerHTML = `
    <div class="dp-header">
      <div class="dp-title">${escHtml(feed.name)}</div>
      <div class="dp-sub">${escHtml(feed.agency)}</div>
      <div class="dp-badges">
        <span class="dp-badge" style="background:var(--bg3);color:var(--tx1);border-color:var(--bg4)">${feed.state}</span>
        ${pills}
        ${statusBadge}
      </div>
    </div>
    ${alertBlock}
    <div class="dp-section"><div class="dp-section-title">Feed Quality</div>${rows}</div>
    ${toggleBlock}`;

  document.getElementById('btn-toggle-wz')?.addEventListener('click', async () => {
    if (isFeedLayerVisible(feed.id)) {
      hideFeedLayer(feed.id);
    } else {
      await loadFeedEvents(feed.id);
    }
    renderFeedList();
    showFeedDetail(feed, state.results[feed.id]);
  });

  document.getElementById('detail-panel').classList.remove('panel-hidden');
}

function hideDetailPanel() {
  document.getElementById('detail-panel').classList.add('panel-hidden');
  state.selected = null;
  document.querySelectorAll('.feed-card').forEach(el => el.classList.remove('selected'));
}

function kv(k, v) {
  return `<div class="dp-kv"><span class="dp-k">${escHtml(k)}</span><span class="dp-v">${escHtml(String(v))}</span></div>`;
}

// ── Sidebar ───────────────────────────────────────────────────────────────────
function renderFeedList() {
  const { corridor, dataType, state: stFilter } = state.filters;
  const visible = state.feeds.filter(f => {
    if (corridor !== 'all' && !f.corridors.includes(corridor)) return false;
    if (dataType  && f.dataType !== dataType)  return false;
    if (stFilter  && f.state   !== stFilter)   return false;
    return true;
  });

  const container = document.getElementById('feed-list');
  container.innerHTML = visible.length
    ? visible.map(f => buildCard(f)).join('')
    : '<div style="padding:20px;text-align:center;color:var(--tx3)">No feeds match filters</div>';

  container.querySelectorAll('.feed-card').forEach(el => {
    el.addEventListener('click', () => selectFeed(el.dataset.id));
  });
}

function buildCard(feed) {
  const result     = state.results[feed.id];
  const checking   = state.checkingSet.has(feed.id);
  const evts       = state.events[feed.id];
  const isSelected = state.selected === feed.id;
  const layerVis   = isFeedLayerVisible(feed.id);

  const dotColor = checking ? '#94a3b8'
    : !result              ? '#94a3b8'
    : result.requiresKey   ? '#6366f1'
    : result.dataStale     ? '#475569'
    : result.accessible === false ? '#ef4444'
    : layerVis             ? '#22c55e'
    : result.accessible    ? '#0ea5e9'
    : '#64748b';

  const typeCls   = feed.dataType === 'wzdx' ? 'type-wzdx' : feed.format === 'kml' ? 'type-kml' : 'type-incident';
  const typeLabel = feed.dataType === 'wzdx' ? 'WZDx' : feed.format === 'kml' ? 'KML' : '511';

  const corridorPills = feed.corridors.map(c =>
    `<span class="corridor-pill ${c==='I-10'?'pill-i10':'pill-i20'}">${c}</span>`).join('');

  let badge = '';
  if (checking) {
    badge = '<span class="event-count-badge badge-checking">Checking…</span>';
  } else if (!result) {
    badge = '<span class="event-count-badge badge-checking">—</span>';
  } else if (result.requiresKey) {
    badge = '<span class="event-count-badge badge-key">🔑 Key</span>';
  } else if (feed.status === 'inactive') {
    badge = '<span class="event-count-badge badge-inactive">No API</span>';
  } else if (!result.accessible) {
    badge = '<span class="event-count-badge badge-error">✕ Error</span>';
  } else if (layerVis) {
    const n = evts?.features?.length ?? result.eventCount ?? 0;
    badge = `<span class="event-count-badge badge-loaded">📍 ${n.toLocaleString()} on map</span>`;
  } else {
    const n = evts?.features?.length ?? result.eventCount ?? 0;
    badge = `<span class="event-count-badge badge-checking">${n.toLocaleString()} events</span>`;
  }

  const ageHint = (result?.timeliness && feed.dataType === 'wzdx' && !result.dataStale)
    ? `<div class="card-age">Updated ${formatAge(result.timeliness.ageMin)} ago</div>`
    : result?.dataStale
    ? `<div class="card-age" style="color:var(--org)">⚠ Stale data</div>`
    : '';

  return `
    <div class="feed-card ${isSelected ? 'selected' : ''}" data-id="${feed.id}">
      <div class="card-row1">
        <span class="card-dot ${checking ? 'checking' : ''}" style="background:${dotColor}"></span>
        <span class="card-name">${feed.name}</span>
        <span class="type-badge ${typeCls}">${typeLabel}</span>
      </div>
      <div class="card-agency">${feed.agency}</div>
      <div class="card-row2">
        <span class="state-pill">${feed.state}</span>
        ${corridorPills}
        ${badge}
      </div>
      ${ageHint}
    </div>`;
}

function selectFeed(id) {
  state.selected = id;
  document.querySelectorAll('.feed-card').forEach(el =>
    el.classList.toggle('selected', el.dataset.id === id));
  const card = document.querySelector(`.feed-card[data-id="${id}"]`);
  card?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });

  const feed   = state.feeds.find(f => f.id === id);
  const result = state.results[id];
  showFeedDetail(feed, result);

  // Zoom to events if loaded
  const layer = state.layers[id];
  if (layer && map.hasLayer(layer)) {
    const bounds = layer.getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [40,40], maxZoom: 10 });
  }
}

// ── Nav chips ─────────────────────────────────────────────────────────────────
function updateNavChips() {
  const accessible = Object.values(state.results).filter(r => r.accessible).length;
  let totalEvents = 0, wzCount = 0, incCount = 0;
  for (const [id, evts] of Object.entries(state.events)) {
    const n = evts.features?.length || 0;
    totalEvents += n;
    const feed = state.feeds.find(f => f.id === id);
    if (feed?.dataType === 'wzdx')     wzCount  += n;
    if (feed?.dataType === 'incident') incCount += n;
  }
  setText('chip-total',  state.feeds.length, 'span');
  setText('chip-events', totalEvents || '—', 'span');
  setText('chip-wz',     wzCount     || '—', 'span');
  setText('chip-inc',    incCount    || '—', 'span');
}

function setText(id, val, sel) {
  const el = document.getElementById(id)?.querySelector(sel);
  if (el) el.textContent = val;
}

// ── Progress ──────────────────────────────────────────────────────────────────
function updateProgress(done, total) {
  const area = document.getElementById('check-progress');
  if (done >= total) {
    area.hidden = true;
    const el = document.getElementById('last-refresh');
    if (el) el.textContent = `Checked ${new Date().toLocaleTimeString()}`;
  } else {
    area.hidden = false;
    document.getElementById('progress-fill').style.width  = `${Math.round((done/total)*100)}%`;
    document.getElementById('progress-count').textContent = `${done}/${total}`;
  }
}

// ── Feed loading ──────────────────────────────────────────────────────────────
const BATCH = 4;

async function runChecks(feeds) {
  let done = 0;
  updateProgress(0, feeds.length);

  for (let i = 0; i < feeds.length; i += BATCH) {
    const batch = feeds.slice(i, i + BATCH);
    batch.forEach(f => state.checkingSet.add(f.id));
    renderFeedList();

    await Promise.all(batch.map(async feed => {
      const ctrl = new AbortController();
      const tid  = setTimeout(() => ctrl.abort(), 35000);
      try {
        const res  = await fetch(`/api/feeds/${feed.id}/check`, { signal: ctrl.signal });
        state.results[feed.id] = await res.json();
      } catch (e) {
        state.results[feed.id] = {
          id: feed.id, accessible: false,
          error: e.name === 'AbortError' ? 'Check timed out' : e.message,
          requiresKey: feed.requiresKey, checked: new Date().toISOString(), eventCount: 0,
        };
      } finally {
        clearTimeout(tid);
      }
      state.checkingSet.delete(feed.id);
      done++;
      updateProgress(done, feeds.length);
      renderFeedList();
      updateNavChips();
      updateStateChoropleth();
    }));
  }

}

async function loadAllEvents(feeds) {
  await Promise.all(feeds.map(async feed => {
    try {
      const res  = await fetch(`/api/feeds/${feed.id}/events`);
      const data = await res.json();
      state.events[feed.id] = data;
      addEventLayer(feed.id, data);
      renderFeedList();
      updateNavChips();
    } catch (_) { /* ignore */ }
  }));
}

// ── Filters ───────────────────────────────────────────────────────────────────
function buildStateFilter() {
  const states = [...new Set(state.feeds.map(f => f.state))].sort();
  const sel = document.getElementById('filter-state');
  sel.innerHTML = '<option value="">All States</option>'
    + states.map(s => `<option value="${s}">${s}</option>`).join('');
}

function bindFilters() {
  document.getElementById('corridor-btns').addEventListener('click', e => {
    const btn = e.target.closest('.btn-corridor');
    if (!btn) return;
    document.querySelectorAll('.btn-corridor').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.filters.corridor = btn.dataset.corridor;
    applyAllFilters();
    renderFeedList();
  });

  document.getElementById('filter-type').addEventListener('change', e => {
    state.filters.dataType = e.target.value;
    applyAllFilters();
    renderFeedList();
  });

  document.getElementById('filter-state').addEventListener('change', e => {
    state.filters.state = e.target.value;
    applyAllFilters();
    renderFeedList();
  });
}

// ── Init ──────────────────────────────────────────────────────────────────────
async function init() {
  initMap();
  await loadCorridors();

  const res   = await fetch('/api/feeds');
  state.feeds = await res.json();

  buildStateFilter();
  bindFilters();
  renderFeedList();
  initStateChoropleth();

  document.getElementById('panel-close').addEventListener('click', hideDetailPanel);
  document.getElementById('btn-bridges').addEventListener('click', toggleBridges);

  document.getElementById('refresh-btn').addEventListener('click', () => {
    state.results = {};
    state.events  = {};
    for (const layer of Object.values(state.layers)) map.removeLayer(layer);
    state.layers  = {};
    renderFeedList();
    updateNavChips();
    updateStateChoropleth();
    runChecks(state.feeds);
  });

  await runChecks(state.feeds);
}

// ── Utilities ─────────────────────────────────────────────────────────────────
function escHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function formatAge(minutes) {
  if (!minutes && minutes !== 0) return 'Unknown';
  if (minutes < 1)    return 'just now';
  if (minutes < 60)   return `${minutes}m`;
  if (minutes < 1440) return `${Math.round(minutes/60)}h`;
  return `${Math.round(minutes/1440)}d`;
}

document.addEventListener('DOMContentLoaded', init);
