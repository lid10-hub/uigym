{
'use strict';
const D = window.DATA, P = D.PACES;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (n, s = 20, w = 2) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${window.ICONS[n] || ''}</svg>`;
const fmt = n => Math.round(n).toLocaleString('en-US');
const person = id => D.PEOPLE.find(p => p.id === id) || ME();
const route = id => D.ROUTES.find(r => r.id === id);
const group = id => D.GROUPS.find(g => g.id === id);

/* ---------- state ---------- */
const S = {
  screen: 'boarding', slide: 0,
  me: { id: 'me', name: '', age: 27, job: 'הייטק', hood: 'לב העיר', hoodMode: 'loc', customHood: '', ints: ['עיצוב', 'קפה', 'צילום'], paces: ['brisk'], styles: ['interest'], color: '#7c5cf2', health: '', digitel: false },
  tab: 'map', paceFilter: 'all', showPerks: true,
  coins: 340, today: 5820, goal: 6400, streak: 4,
  saved: ['bengurion', 'yarkon'], mine: ['g1', 'g6'],
  sheet: null, push: null, groupsSeg: 'search', routesSeg: 'groups', sort: 'match', q: '',
  selRoute: null, selGroup: null, toastShown: false, filterOpen: false, vouchers: [{ pid: 'k6', at: 'מהליכה ביום שישי' }], tiltI: 1, info: null, obJoin: [], mapFull: false, storeCat: 'all'
};
const ME = () => ({ ...S.me, name: S.me.name || 'נועה' });

/* ---------- map ---------- */
let MAP = null, mapEl = null, mapReady = false;
const COORDS = {}; // route id -> coords
const park = document.createElement('div'); park.style.display = 'none';
function bootMap() {
  mapEl = document.createElement('div'); mapEl.className = 'map-slot'; mapEl.dir = 'ltr';
  const ld = document.createElement('div'); ld.className = 'map-load';
  ld.innerHTML = `<div><div class="logo">${logo()}<span>זזים</span></div><div class="bar"><i></i></div><small>טוען את תל אביב…</small></div>`;
  mapEl.appendChild(ld); park.appendChild(mapEl);
  TLVMap.load('./', f => { ld.querySelector('i').style.width = Math.round(f * 100) + '%'; ld.querySelector('small').textContent = `טוען את תל אביב… ${Math.round(f * 100)}%`; })
    .then(() => {
      for (const r of D.ROUTES) { const x = TLVMap.loop(r.wps); COORDS[r.id] = x.coords; r.km = x.meters / 1000; }
      MAP = TLVMap.create(mapEl, { drift: S.screen === "boarding", onStart: () => mapTouched() });
      mapReady = true; ld.classList.add('done');
      sceneFor(); render(true);
    }).catch(e => { ld.querySelector('small').textContent = 'המפה לא נטענה'; console.error(e); });
}
function mapTouched() { if (S.screen === 'app' && S.tab === 'map' && !S.push && !S.sheet && !S.listMode && !S.mapFull) A.full(); }
const minutes = (r, pace) => Math.round(r.km / P[pace].kmh * 60);

function pinEl(html, cls, onClick) { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; if (onClick) d.addEventListener('click', e => { e.stopPropagation(); onClick(); }); return d; }
function meEl() { return pinEl('', 'me'); }
const ME_POS = [32.0752, 34.7768];

/* what the map shows for the current screen */
function sceneFor() {
  if (!MAP) return;
  const sc = S.screen;
  if (sc === 'boarding' || sc.startsWith('ob')) {
    MAP.setDrift(true);
    MAP.view({ lat: 32.0700, lng: 34.7745, dist: 175, tilt: .8, bear: .35 }, sc === 'boarding' && !S._boarded);
    MAP.setRoutes(['rothschild', 'ganmeir', 'bengurion', 'nordau', 'tayelet', 'dizengoff'].map((id, i) => ({ coords: COORDS[id], color: [0x4338ca, 0x4cc3f0, 0x3478f6, 0x4338ca, 0x4cc3f0, 0x12a05c][i], width: .34 })));
    MAP.setMarkers([]);
    S._boarded = true; return;
  }
  MAP.setDrift(false);
  if (S.push && S.push.type === 'live') return liveScene();
  if (S.push && S.push.type !== 'group') return;
  if (S.push && S.push.type === 'group') {
    const g = group(S.push.id), r = route(g.route);
    MAP.fit(COORDS[r.id], { top: .12, bottom: .22, tilt: .55, bear: .4 });
    MAP.setRoutes([{ live: g.id === nextGroup().id, coords: COORDS[r.id], color: hex(P[g.pace].color), width: .58 }]);
    MAP.setMarkers([{ ...ll(COORDS[r.id][0]), el: startPin(g, S.mine.includes(g.id)) }, { ...ll(COORDS[r.id].at(-1)), el: bubble('#ffc53d', 'coffee', 'sq') }]);
    return;
  }
  if (S.tab === 'map' && !S.push) homeScene();
}
const ll = c => ({ lat: c[0], lng: c[1] });
const hex = c => parseInt(c.slice(1), 16);
function bubble(color, ic, cls = '', label) {
  return pinEl(`${label ? `<div class="callout" style="background:${color};border-color:${color}">${label}</div>` : ''}<div class="d" style="background:${color}"><span>${icon(ic, 20, 2.4)}</span></div><div class="sh"></div>`, 'bub ' + cls);
}
function startPin(g, mine, withLabel) {
  const pc = P[g.pace], next = mine && nextGroup() && nextGroup().id === g.id;
  const el = bubble(next ? '#12a05c' : pc.color, 'route', next ? 'next' : mine ? 'mine' : '', withLabel ? `${icon('users', 16)}<span><b>${next ? 'הקבוצה שלי' : esc(g.name)}</b><small>${next ? 'עוד 8 דק׳' : g.day + ' · ' + g.time}</small></span>` : '');
  if (mine && !next) el.querySelector('.d').insertAdjacentHTML('beforeend', `<i class="mine-badge">${icon('check', 16, 3)}</i>`);
  return el;
}
function visibleGroups() { return D.GROUPS.filter(g => S.paceFilter === 'all' || g.pace === S.paceFilter); }
function homeScene() {
  const gs = visibleGroups();
  const byRoute = {};
  gs.forEach(g => (byRoute[g.route] = byRoute[g.route] || []).push(g));
  const sel = S.selRoute;
  const tilt = [.35, .82, 1.2][S.tiltI];
  MAP.setDrift(!!sel, .0012);
  if (sel) MAP.fit(COORDS[sel], { top: .08, bottom: .5, tilt: .8, orbit: true });
  else if (S.focus && COORDS[S.focus]) MAP.fit(COORDS[S.focus], { top: .2, bottom: .3, tilt });
  else MAP.view({ lat: ME_POS[0] - .0022, lng: ME_POS[1] + .0004, dist: 78, tilt, bear: .3 });
  const routes = [];
  for (const r of D.ROUTES) {
    if (!byRoute[r.id] || (sel && sel !== r.id)) continue;
    const g0 = (sel && group(S.selGroup)) || byRoute[r.id].find(g => S.mine.includes(g.id)) || byRoute[r.id][0];
    routes.push({ live: r.id === route(nextGroup().route).id, coords: COORDS[r.id], color: hex(P[g0.pace].color), width: sel ? .58 : .5 });
  }
  MAP.setRoutes(routes);
  const mk = [];
  for (const r of D.ROUTES) {
    const list = byRoute[r.id]; if (!list) continue;
    const g = list.find(x => S.mine.includes(x.id)) || list[0];
    const mine = S.mine.includes(g.id);
    const el = startPin(g, mine, (mine && g.id === nextGroup().id) || sel === r.id);
    if (sel === r.id) el.classList.add('sel'); else if (sel) el.classList.add('dim');
    el.addEventListener('click', e => { e.stopPropagation(); openRoute(r.id); });
    mk.push({ ...ll(COORDS[r.id][0]), el });
  }
  if (S.showPerks && !sel) for (const k of D.PERKS) { const b = bubble('#ffc53d', k.ic, 'sq'); b.addEventListener('click', e => { e.stopPropagation(); openPerk(k.id); }); mk.push({ lat: k.lat, lng: k.lng, el: b }); }
  if (sel) { const e = bubble('#ffc53d', 'coffee', 'sq'); mk.push({ ...ll(COORDS[sel].at(-1)), el: e }); }
  mk.push({ lat: ME_POS[0], lng: ME_POS[1], el: meEl(), anchor: 'center' });
  MAP.setMarkers(mk);
}
/* ---------- small drawings ---------- */
function logo(s = 30) {
  return `<svg width="${s}" height="${s}" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="#118551"/><path d="M7.5 21.5c3.5 0 4.5-9 8.5-9s4 6.5 8.5 6" stroke="#fffaf3" stroke-width="3.2" fill="none" stroke-linecap="round"/><circle cx="7.5" cy="21.5" r="2.6" fill="#fffaf3"/><circle cx="24.5" cy="18.5" r="2.6" fill="#f5cf86"/></svg>`;
}
function av(p, cls = '') { return `<span class="av ${cls}" style="background:${p.color}">${esc(p.name[0])}</span>`; }
function avs(ids, max = 5) {
  const list = ids.slice(0, max).map(id => av(id === 'me' ? ME() : person(id))).join('');
  return `<span class="avs">${list}${ids.length > max ? `<span class="av more">+${ids.length - max}</span>` : ''}</span>`;
}
function goalPath(p) {
  const P0 = [326, 104], C1 = [250, 118], C2 = [216, 30], M = [160, 52], C3 = [104, 74], C4 = [86, 18], P1 = [22, 30];
  const bz = (a, b, c, d, t) => { const u = 1 - t; return [u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]]; };
  const pt = t => t < .5 ? bz(P0, C1, C2, M, t * 2) : bz(M, C3, C4, P1, (t - .5) * 2);
  const q = Math.min(1, p), [x, y] = pt(q), d = `M${P0}C${C1} ${C2} ${M}C${C3} ${C4} ${P1}`;
  const ticks = [.25, .5, .75].map(t => { const [a, b] = pt(t); return `<circle cx="${a}" cy="${b}" r="3.5" fill="${t <= q ? '#fff' : '#d9d3c7'}"/>`; }).join('');
  return `<svg class="gpath" viewBox="0 0 348 134" aria-label="התקדמות ליעד היומי"><path d="${d}" fill="none" stroke="#ece6db" stroke-width="16" stroke-linecap="round"/><path d="${d}" pathLength="100" fill="none" stroke="var(--d-steps)" stroke-width="16" stroke-linecap="round" stroke-dasharray="${q * 100} 100"/>${ticks}
    <g transform="translate(${P1[0]} ${P1[1]})"><circle r="15" fill="#fff" stroke="#e3ddd1" stroke-width="2"/><path d="M-4 7V-8l9 3.5-9 3.5" fill="none" stroke="var(--ink)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></g>
    <g transform="translate(${x} ${y})"><circle r="13" fill="#fff" stroke="var(--d-steps)" stroke-width="4"/><circle r="4.5" fill="var(--d-steps)"/></g>
    <text x="${P0[0]}" y="128" text-anchor="middle" class="gl">התחלה</text><text x="${P1[0] + 4}" y="62" text-anchor="middle" class="gl">${fmt(S.goal)}</text></svg>`;
}
function rings(list, size) {
  const sw = size * .09; let out = '';
  list.forEach(([p, c, t], i) => { const r = size / 2 - sw / 2 - i * (sw + 3), C = 2 * Math.PI * r; out += `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" style="stroke:${t}" stroke-width="${sw}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" style="stroke:${c}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - Math.min(1, p))}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`; });
  return `<svg viewBox="0 0 ${size} ${size}">${out}</svg>`;
}
function ring(pct, size, sw, color, track = '#efe6da') {
  const r = (size - sw) / 2, c = 2 * Math.PI * r, o = c * (1 - Math.min(1, pct));
  return `<svg viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${sw}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${o}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
}
const THUMBS = {};
function thumb(rid, color) {
  const key = rid + color; if (THUMBS[key]) return THUMBS[key];
  const cs = COORDS[rid]; if (!cs) return '';
  const pr = cs.map(([la, ln]) => TLVMap.proj(la, ln));
  let x0 = Math.min(...pr.map(p => p.x)), x1 = Math.max(...pr.map(p => p.x)), z0 = Math.min(...pr.map(p => p.z)), z1 = Math.max(...pr.map(p => p.z));
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, half = Math.max(x1 - x0, z1 - z0) / 2 * 1.35 + .5;
  const T = p => [((p.x - cx) / half * 37 + 37).toFixed(1), ((p.z - cz) / half * 37 + 37).toFixed(1)];
  // nearby streets from the real walking graph
  const g = TLVMap.graph(); let streets = '';
  const inb = n => { const p = TLVMap.proj(n[0], n[1]); return Math.abs(p.x - cx) < half * 1.05 && Math.abs(p.z - cz) < half * 1.05; };
  const segs = [];
  for (let i = 0; i < g.nodes.length; i += 1) { if (!inb(g.nodes[i])) continue; for (const [j] of g.adj[i]) if (j > i && inb(g.nodes[j])) segs.push([i, j]); if (segs.length > 1400) break; }
  streets = segs.map(([i, j]) => { const a = T(TLVMap.proj(...g.nodes[i])), b = T(TLVMap.proj(...g.nodes[j])); return `M${a}L${b}`; }).join('');
  const d = pr.map((p, i) => (i ? 'L' : 'M') + T(p)).join('');
  const s = T(pr[0]), e = T(pr.at(-1));
  return (THUMBS[key] = `<svg viewBox="0 0 74 74"><path d="${streets}" stroke="#e4ddd1" stroke-width="1.4" fill="none" stroke-linecap="round"/><path d="${d}" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" stroke="${color}" stroke-width="3.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${s[0]}" cy="${s[1]}" r="4.2" fill="${color}" stroke="#fff" stroke-width="2"/><circle cx="${e[0]}" cy="${e[1]}" r="4.2" fill="#e2a93b" stroke="#fff" stroke-width="2"/></svg>`);
}
const ARTS = {
  coffee: `<rect width="64" height="64" fill="#f1e2cf"/><ellipse cx="32" cy="50" rx="20" ry="5" fill="#e3cdb2"/><path d="M17 26h28v12a12 12 0 0 1-12 12h-4a12 12 0 0 1-12-12z" fill="#fff"/><path d="M45 30h3a5 5 0 0 1 0 10h-4" stroke="#fff" stroke-width="3.5" fill="none"/><ellipse cx="31" cy="26" rx="14" ry="3.5" fill="#8a5a3c"/><path d="M26 12c-3 3 3 5 0 9M34 11c-3 3 3 5 0 9" stroke="#c9a98a" stroke-width="2.4" fill="none" stroke-linecap="round"/>`,
  bakery: `<rect width="64" height="64" fill="#fbe6c3"/><path d="M10 40c4-14 14-20 22-20s18 6 22 20c-6-4-10-4-14-2-3-6-13-6-16 0-4-2-8-2-14 2z" fill="#e7a24a"/><path d="M24 38c2-8 14-8 16 0M18 39c1-8 6-14 10-15M46 39c-1-8-6-14-10-15" stroke="#c97f2a" stroke-width="2.2" fill="none" stroke-linecap="round"/>`,
  yoga: `<rect width="64" height="64" fill="#dcefe3"/><circle cx="44" cy="18" r="8" fill="#f5c13d"/><rect x="10" y="44" width="44" height="7" rx="3.5" fill="#118551"/><circle cx="31" cy="22" r="4" fill="#3a332e"/><path d="M31 27v10M31 30l-9-5M31 30l9-5M31 37l-8 7M31 37l8 7" stroke="#3a332e" stroke-width="3.2" stroke-linecap="round"/>`,
  icecream: `<rect width="64" height="64" fill="#fde2e2"/><path d="M22 32h20l-10 24z" fill="#e3b26e"/><path d="M25 36l12 8M39 36l-12 8" stroke="#c9914a" stroke-width="1.6"/><circle cx="26" cy="27" r="8" fill="#9fdcc4"/><circle cx="38" cy="27" r="8" fill="#f59fb0"/><circle cx="32" cy="19" r="7" fill="#fff3d6"/>`,
  book: `<rect width="64" height="64" fill="#e1ebfa"/><path d="M12 20c7-3 14-3 20 2v26c-6-5-13-5-20-2z" fill="#fff"/><path d="M52 20c-7-3-14-3-20 2v26c6-5 13-5 20-2z" fill="#f7f3ea"/><path d="M12 46c7-3 14-3 20 2 6-5 13-5 20-2" stroke="#2f6fe4" stroke-width="3" fill="none"/><path d="M17 27h9M17 32h9M38 27h9M38 32h9" stroke="#c8d6ee" stroke-width="2" stroke-linecap="round"/>`,
  falafel: `<rect width="64" height="64" fill="#efe7cf"/><path d="M12 36a20 20 0 0 0 40 0z" fill="#e8c98d"/><circle cx="24" cy="34" r="5" fill="#8a5a2c"/><circle cx="33" cy="31" r="5" fill="#9a6532"/><circle cx="42" cy="34" r="5" fill="#8a5a2c"/><path d="M18 30c4-6 8-2 10-6M36 26c3-4 8-2 10 2" stroke="#5fae4f" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="29" cy="27" r="2.5" fill="#e0533d"/>`,
  garden: `<rect width="64" height="64" fill="#dcefe3"/><rect x="10" y="40" width="44" height="12" rx="4" fill="#a4724a"/><path d="M20 40v-8M32 40V26M44 40v-10" stroke="#118551" stroke-width="3" stroke-linecap="round"/><ellipse cx="17" cy="31" rx="5" ry="3" fill="#22c274"/><ellipse cx="36" cy="24" rx="6" ry="3.5" fill="#22c274"/><ellipse cx="47" cy="29" rx="5" ry="3" fill="#118551"/>`
};
const art = k => `<svg viewBox="0 0 64 64" aria-hidden="true">${ARTS[k] || ARTS.coffee}</svg>`;
function giftBox(s = 64) {
  return `<svg class="box" width="${s}" height="${s}" viewBox="0 0 64 64" aria-hidden="true"><ellipse cx="32" cy="58" rx="22" ry="4" fill="#5a3f2a22"/><rect x="10" y="26" width="44" height="30" rx="6" fill="#118551"/><rect x="10" y="26" width="44" height="8" rx="4" fill="#a9472a" opacity=".5"/><rect x="7" y="18" width="50" height="12" rx="5" fill="#d9744b"/><rect x="28" y="18" width="8" height="38" fill="#e2a93b"/><path d="M32 18c-6-10-16-8-14-2 1 3 8 3 14 2zm0 0c6-10 16-8 14-2-1 3-8 3-14 2z" fill="#e2a93b"/><rect x="7" y="18" width="50" height="3" rx="1.5" fill="#fff" opacity=".35"/></svg>`;
}
function qr(seed = 7) {
  let s = seed * 9973; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  const N = 23; let r = '';
  const finder = (x, y) => `<rect x="${x}" y="${y}" width="7" height="7" fill="#1e1c1a"/><rect x="${x + 1}" y="${y + 1}" width="5" height="5" fill="#fff"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" fill="#1e1c1a"/>`;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const inF = (x < 8 && y < 8) || (x > N - 9 && y < 8) || (x < 8 && y > N - 9); if (!inF && rnd() < .48) r += `<rect x="${x}" y="${y}" width="1" height="1" fill="#1e1c1a"/>`; }
  return `<svg viewBox="0 0 ${N} ${N}" shape-rendering="crispEdges">${r}${finder(0, 0)}${finder(N - 7, 0)}${finder(0, N - 7)}</svg>`;
}

/* ---------- render ---------- */
const root = () => $('#root');
function render(keepAnim) {
  if (mapEl && mapEl.parentNode !== park) park.appendChild(mapEl);
  const sc = S.screen;
  let html = '';
  if (sc === 'boarding') html = boarding();
  else if (sc.startsWith('ob')) html = onboarding();
  else if (sc === 'later') html = later();
  else html = appShell();
  root().innerHTML = html;
  const slot = root().querySelector('.map-slot-host');
  if (slot && mapEl) { slot.appendChild(mapEl); MAP && MAP.resume(); } else if (MAP) MAP.pause();
  after();
}
function go(screen) { S.screen = screen; render(); sceneFor(); }

/* boarding */
const SLIDES = [['זזים ביחד,\nבקצב שאפשר לדבר בו'], ['מסלולים שקטים\nוירוקים בתל אביב'], ['כל צעד שווה\nהפתעה מדיגיתל']];
function boarding() {
  return `<section class="screen board"><div class="map-slot-host" style="position:absolute;inset:0"></div><div class="shade"></div>
  <div class="brand"><span class="clay-pill logo" style="height:52px;padding:0 18px 0 12px">${logo(30)}<span>זזים</span></span></div>
  <div class="card">
    <div class="slides" id="slides">${SLIDES.map(([h]) => `<div class="slide"><h1>${esc(h).replace('\n', '<br>')}</h1></div>`).join('')}</div>
    <div class="dots">${SLIDES.map((_, i) => `<i class="${i === S.slide ? 'on' : ''}"></i>`).join('')}</div>
    <button class="btn btn-primary" data-act="ob-start">בואו נתחיל</button>
    <button class="btn-ghost" data-act="skip">כבר יש לי חשבון</button>
  </div></section>`;
}

/* onboarding */
const OB = ['ob-about', 'ob-hood', 'ob-ints', 'ob-pace', 'ob-style', 'ob-health', 'ob-digitel', 'ob-match'];
function obFrame(title, lead, body, foot, info) {
  const i = OB.indexOf(S.screen);
  return `<section class="screen ob">
    <div class="ob-top"><button class="icon-btn" data-act="ob-back" aria-label="חזרה">${icon('chevron-right', 20, 2.5)}</button><div class="prog">${OB.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</div></div>
    <div class="h-row"><h1>${title}</h1>${info ? `<button class="info" data-act="info" data-v="${S.screen}" aria-label="מידע נוסף">?</button>` : ''}${info && S.info === S.screen ? `<div class="tip-float" role="tooltip">${info}</div>` : ''}</div>
    ${lead ? `<p class="lead">${lead}</p>` : ''}
    <div class="ob-body scroll">${body}</div>
    <div class="ob-foot">${foot}</div></section>`;
}
const chipList = (items, sel, act, multi) => `<div class="chips">${items.map(x => `<button class="chip ${(multi ? sel.includes(x) : sel === x) ? 'on' : ''}" data-act="${act}" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
const hoodValid = v => (v || '').trim().length >= 3 && /[\u0590-\u05FFa-zA-Z]/.test(v);
const tick = (sq) => `<span class="tick${sq ? ' sq' : ''}">${icon('check', 16, 3)}</span>`;
function onboarding() {
  const m = S.me, sc = S.screen;
  if (sc === 'ob-about') return obFrame('נעים להכיר', '',
    `<label class="label" for="nm">שם פרטי</label><input id="nm" class="field" placeholder="למשל: נועה" value="${esc(m.name)}" autocomplete="given-name">
     <span class="label">גיל</span><div class="stepper"><button class="icon-btn" data-act="age" data-v="-1" aria-label="פחות">${icon('chevron-right')}</button><span class="v num">${m.age}</span><button class="icon-btn" data-act="age" data-v="1" aria-label="יותר">${icon('chevron-left')}</button></div>
     <span class="label">מה את/ה עושה ביום-יום?</span>${chipList(D.JOBS, m.job, 'job')}`,
    `<button class="btn btn-primary" id="nextBtn" data-act="ob-next" ${m.name.trim() ? '' : 'disabled'}>המשך</button>`);
  if (sc === 'ob-hood') {
    const loc = m.hoodMode === 'loc';
    const chips = D.HOODS.map(x => `<button class="chip ${m.hoodMode !== 'custom' && m.hood === x ? 'on' : ''}" data-act="hood" data-v="${esc(x)}">${loc && x === 'לב העיר' ? `<span class="pin-ic">${icon('locate-fixed', 16, 2.4)}</span>` : ''}${esc(x)}</button>`).join('');
    const custom = m.hoodMode === 'custom';
    return obFrame('איפה את/ה גר/ה?', '',
      `<button class="clay-card loc ${loc ? 'on' : ''}" data-act="use-loc"><span class="ic">${icon('locate-fixed', 20)}</span><span><b>המיקום שלי</b><small>${loc ? 'זוהה: לב העיר' : 'כבוי, בחרת שכונה ידנית'}</small></span><span class="sw"></span></button>
       <div class="chips">${chips}<button class="chip add ${custom ? 'on' : ''}" data-act="hood-custom">${icon('plus', 16, 2.6)}${custom && m.customHood ? esc(m.customHood) : 'שכונה אחרת'}</button></div>
       ${custom ? `<div class="fieldwrap ${hoodValid(m.customHood) ? 'valid' : ''}" id="hoodWrap"><input id="hoodIn" class="field" placeholder="הקלידו שכונה או כתובת" value="${esc(m.customHood)}" autocomplete="off"><span class="ok">${icon('check', 16, 3)}</span></div><div class="fieldnote" id="hoodNote">${hoodValid(m.customHood) ? 'נקלט: ' + esc(m.customHood.trim()) + ', תל אביב-יפו' : ''}</div>` : ''}`,
      `<button class="btn btn-primary" data-act="ob-next" ${m.hoodMode === 'custom' && !hoodValid(m.customHood) ? 'disabled' : ''}>המשך</button>`);
  }
  if (sc === 'ob-ints') return obFrame('על מה כיף לך לדבר?', 'בחר/י לפחות 2',
    `<div style="height:8px"></div>${chipList(D.INTERESTS, m.ints, 'int', true)}`,
    `<button class="btn btn-primary" data-act="ob-next" ${m.ints.length >= 2 ? '' : 'disabled'}>המשך · ${m.ints.length} נבחרו</button>`);
  if (sc === 'ob-pace') return obFrame('איך נוח לך לזוז?', 'אפשר לבחור יותר מאחד',
    `<div style="display:grid;gap:12px;margin-top:12px">${Object.entries(P).map(([k, p]) => `<button class="opt ${m.paces.includes(k) ? 'on' : ''}" data-act="pace" data-v="${k}"><span class="ic" style="background:${p.color};color:#fff">${icon(k === 'jog' ? 'zap' : k === 'brisk' ? 'activity' : 'footprints', 24)}</span><span><b>${p.name}</b><small>${p.desc}</small></span>${tick(true)}</button>`).join('')}</div>`,
    `<button class="btn btn-primary" data-act="ob-next" ${m.paces.length ? '' : 'disabled'}>המשך</button>`,
    'כל מפגש מוגדר מראש לקצב אחד, והקבוצה הולכת יחד מההתחלה עד הסוף. מהיר מספיק כדי להגן על הלב והמוח, ואיטי מספיק כדי לדבר. המפה תסונן לפי מה שבחרת.');
  if (sc === 'ob-style') return obFrame('עם מי בא לך ללכת?', 'אפשר לבחור את שניהם',
    `<div style="display:grid;gap:12px;margin-top:12px">
      <button class="opt ${m.styles.includes('interest') ? 'on' : ''}" data-act="style" data-v="interest"><span class="ic" style="background:var(--terra-l);color:var(--terra)">${icon('sparkles', 24)}</span><span><b>תחום עניין משותף</b><small>${esc(m.ints.slice(0, 2).join(', '))} ועוד</small></span>${tick(true)}</button>
      <button class="opt ${m.styles.includes('mix') ? 'on' : ''}" data-act="style" data-v="mix"><span class="ic" style="background:#e2ebfd;color:#2f6fe4">${icon('shuffle', 24)}</span><span><b>מיקס אקראי</b><small>להכיר עולמות חדשים</small></span>${tick(true)}</button></div>`,
    `<button class="btn btn-primary" data-act="ob-next" ${m.styles.length ? '' : 'disabled'}>המשך</button>`);
  if (sc === 'ob-health') {
    const src = [['apple', 'Apple Health', 'heart-pulse', '#e0463e'], ['google', 'Google Health Connect', 'activity', '#3f7d8c']];
    return obFrame('סנכרון צעדים', 'היעד היומי יחושב לבד מהממוצע שלך',
      `<div style="display:grid;gap:12px;margin-top:14px">${src.map(([k, n, ic, c]) => `<button class="opt ${m.health === k ? 'ok' : ''}" data-act="health" data-v="${k}"><span class="ic" style="background:#fff;color:${c}">${icon(ic, 24)}</span><span><b>${n}</b>${m.health === k ? '<small style="color:#157350;font-weight:800">מסונכרן</small>' : ''}</span>${m.health === k ? tick() : icon('chevron-left')}</button>`).join('')}</div>
      ${m.health ? `<div class="clay-card" style="padding:16px;margin-top:16px"><div style="display:flex;align-items:baseline;justify-content:space-between"><span class="muted" style="font-weight:700;font-size:12px">ממוצע יומי</span><b class="num" style="font-size:18px">4,820</b></div>
        <div style="display:flex;align-items:baseline;justify-content:space-between;margin-top:6px"><span style="font-weight:800">היעד שלך</span><b class="num" style="font-size:30px;color:var(--terra)">5,820</b></div>
        <div class="ramp" style="height:40px">${[5820, 6100, 6400, 6700, 6900, 7000].map((v, i) => `<i class="${i === 0 ? 'now' : ''}" style="height:${(v - 5000) / 2000 * 100}%"></i>`).join('')}</div><div class="ramp-l"><span>השבוע</span><span>7,000</span></div></div>` : ''}`,
      m.health ? `<button class="btn btn-primary" data-act="ob-next">המשך</button>` : `<button class="btn-ghost" style="width:100%" data-act="ob-next">אחר כך</button>`);
  }
  if (sc === 'ob-digitel') return obFrame('מתחברים לדיגיתל', 'מטבעות מההליכות הופכים להפתעות בעיר',
    `<button class="opt ${m.digitel ? 'ok' : ''}" style="margin-top:16px" data-act="digitel"><span class="coin" style="width:46px;height:46px;font-size:18px"></span><span><b>${m.digitel ? '50 מטבעות במתנה' : 'חיבור חשבון דיגיתל'}</b><small style="${m.digitel ? 'color:#157350;font-weight:800' : ''}">${m.digitel ? 'מחובר' : '50 מטבעות מתנת הצטרפות'}</small></span>${m.digitel ? tick() : icon('chevron-left')}</button>
     <div style="display:grid;gap:10px;margin-top:14px">${[['gift', 'הפתעות משתנות בסוף כל הליכה'], ['map-pin', 'הטבות בעסקים לאורך המסלולים']].map(([ic, b]) => `<div class="opt" style="cursor:default;box-shadow:none;background:transparent;border:0;padding:6px 4px"><span class="ic" style="background:#fff1cf;color:#8a6014;width:40px;height:40px;border-radius:13px">${icon(ic, 20)}</span><span><b style="font-size:14px">${b}</b></span></div>`).join('')}</div>`,
    m.digitel ? `<button class="btn btn-primary" data-act="ob-next">המשך</button>` : `<button class="btn-ghost" style="width:100%" data-act="ob-next">דילוג</button>`);
  if (sc === 'ob-match') {
    const picks = rankGroups().slice(0, 3);
    return obFrame(`${esc(ME().name)}, מצאנו לך קבוצות`, '',
      `<div style="margin-top:10px">${picks.map(g => { const pc = P[g.pace], on = S.obJoin.includes(g.id); return `<div class="clay-card mcard"><span class="thumb">${thumb(g.route, pc.color)}</span><div class="mid"><b>${esc(g.name)}</b><small>${g.day} · ${g.time} · ${g.match}% התאמה</small><span class="tag ${pc.cls}">${pc.short}</span></div><button class="jbtn ${on ? 'on' : ''}" data-act="ob-join" data-v="${g.id}">${on ? icon('check', 16, 3) + 'נרשמת' : icon('plus', 16, 3) + 'הצטרפות'}</button></div>`; }).join('')}</div>`,
      `<button class="btn btn-primary" data-act="ob-done">${S.obJoin.length ? `סיום · ${S.obJoin.length} קבוצות` : 'יאללה, לזוז'}</button>`);
  }
}
function later() {
  return `<section class="screen loading"><div style="text-align:center"><div class="logo" style="justify-content:center;font-size:30px">${logo(44)}<span>זזים</span></div><div class="bar"><i></i></div></div></section>`;
}
/* ---------- app ---------- */
function rankGroups() {
  const m = ME();
  return D.GROUPS.map(g => {
    const mem = g.members.map(person);
    const shared = new Set(mem.flatMap(p => p.ints).filter(x => m.ints.includes(x))).size;
    let score = 62 + shared * 5 + (m.paces.includes(g.pace) ? 12 : 0) + (m.styles.includes(g.style) ? 6 : 0) - (D.ROUTES.indexOf(route(g.route)) % 3) * 2;
    return { ...g, match: Math.min(98, score) };
  }).sort((a, b) => b.match - a.match);
}
function groupCard(g, compact) {
  const r = route(g.route), pc = P[g.pace], mine = S.mine.includes(g.id);
  return `<button class="clay-card gcard2" data-act="open-group" data-v="${g.id}"><span class="thumb">${thumb(r.id, pc.color)}</span>
    <span class="g2"><span class="gl-row"><b>${esc(g.name)}</b>${mine ? `<span class="tag t-mine">${icon('check', 16, 3)}רשום/ה</span>` : `<span class="match">${g.match}%</span>`}</span>
      <span class="gl-meta">${g.day} · ${g.time} · ${r.km ? r.km.toFixed(1) : '–'} ק״מ</span>
      <span class="gl-tags"><span class="tag ${pc.cls}">${pc.short}</span>${g.style === 'mix' ? `<span class="tag t-soft">מיקס</span>` : g.ints.map(x => `<span class="tag t-soft">${esc(x)}</span>`).join('')}</span>
      ${compact ? '' : avs(g.members, 6)}</span></button>`;
}
function topbar() {
  return `<div class="topbar"><div class="grp">
    <button class="icon-btn" data-act="profile" aria-label="פרופיל והגדרות" style="background:${ME().color};color:#fff;font:700 18px/1 var(--display)">${esc(ME().name[0])}</button>
    <button class="icon-btn" data-act="friends" aria-label="החברים שלי" style="position:relative">${icon('users', 20)}<span class="badge" style="position:absolute;top:-5px;inset-inline-end:-5px;min-width:19px;height:19px;font-size:12px">3</span></button></div>
    <div class="vseg" id="vseg" role="tablist"><button class="${S.listMode ? '' : 'on'}" data-act="view" data-v="map">${icon('map', 18)}מפה</button><button class="${S.listMode ? 'on' : ''}" data-act="view" data-v="list">${icon('list', 18, 2.4)}רשימה</button></div>
    <button class="clay-pill" data-act="tab" data-v="store" aria-label="מטבעות וחנות הטבות"><span class="coin"></span><span class="num" id="coinsTop">${fmt(S.coins)}</span></button></div>`;
}
function tabbar() {
  const T = [['map', 'map', 'בית'], ['routes', 'route', 'המסלולים שלי'], ['store', 'gift', 'הטבות']];
  return `<nav class="tabbar">${T.map(([k, ic, l]) => `<button class="tab ${S.tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${icon(ic, 24)}<span>${l}</span></button>`).join('')}</nav>`;
}
function appShell() {
  if (S.push && S.push.type === 'live') return liveScreen();
  if (S.push && S.push.type === 'finish') return finishScreen();
  let main = '';
  const pt = S.push && S.push.type;
  if (pt === 'group') main = groupPage();
  else if (pt === 'chat' || pt === 'gchat') main = chatPage();
  else if (pt === 'profile') main = profilePage();
  else if (pt === 'friends') main = friendsPage();
  else {
    if (S.tab === 'map') main = homeTab();
    if (S.tab === 'routes') main = routesTab();
    if (S.tab === 'store') main = storePage(true);
    main += tabbar();
  }
  const sl = S.slide === 1 && S.push; S.slide = 0;
  return `<section class="screen app"><div class="pushwrap ${sl ? 'slide-in' : ''}">${main}</div>${sheetHtml()}</section>`;
}
/* map tab */
function nextGroup() { return S.mine.map(group).sort((a, b) => (a.id === 'g1' ? -1 : b.id === 'g1' ? 1 : 0))[0]; }
function homeTab() {
  const f = [['all', 'הכל'], ['calm', P.calm.short], ['brisk', P.brisk.short], ['jog', P.jog.short]];
  const ng = nextGroup(), routeOpen = S.sheet && S.sheet.type === 'route';
  return `<div class="hwrap ${S.listMode ? 'list' : ''} ${S.mapFull ? 'full' : ''} ${routeOpen ? 'routeopen' : ''}" id="hwrap">
  <div class="home" id="home"><div class="home-map"><div class="map-slot-host" style="position:absolute;inset:0"></div>
    <div class="mctl">
      <button class="icon-btn ${S.filterOpen || S.paceFilter !== 'all' ? 'on' : ''}" data-act="filter" aria-label="סינון">${icon('sliders-horizontal', 20)}</button>
      <button class="icon-btn" data-act="tilt" aria-label="זווית המפה">${icon('axis-3d', 20)}</button>
      <button class="icon-btn" data-act="north" aria-label="כיוון לצפון"><span id="northIc" style="display:grid">${icon('compass', 20)}</span></button>
      <button class="icon-btn" data-act="locate" aria-label="מרכוז למיקום שלי">${icon('locate-fixed', 20)}</button></div>
    ${S.filterOpen ? `<div class="clay-card fpop"><span class="label">${icon('activity', 16)}קצב הליכה</span><div class="chips">${f.map(([k, l]) => `<button class="chip ${S.paceFilter === k ? 'on' : ''}" data-act="pf" data-v="${k}">${k !== 'all' ? `<i class="dot" style="background:${P[k].color}"></i>` : ''}${l}</button>`).join('')}</div>
      <span class="label">${icon('layers', 16)}מה מוצג במפה</span><div class="chips"><button class="chip ${S.showPerks ? 'on' : ''}" data-act="perks"><span class="coin" style="width:16px;height:16px"></span>הטבות דיגיתל</button></div></div>` : ''}
    ${routeOpen && S.sheet.id === route(ng.route).id ? `<button class="livecard map-live" data-act="open-group" data-v="${ng.id}"><i class="live-dot"></i><span style="flex:1"><b>עכשיו בלייב · ${esc(ng.name)}</b><small>יוצאים ב-${ng.time} · 8 מגיעים</small></span>${icon('chevron-left', 20)}</button>` : ''}
    <button class="clay-card next-card" data-act="open-group" data-v="${ng.id}"><span class="when"><span><b class="num">${ng.time}</b><small>${ng.id === 'g1' ? 'בעוד 8 דק׳' : ng.day}</small></span></span><span class="txt"><b>כניסה לקבוצה שלי</b><small>${esc(ng.name)}</small></span><span class="go">${icon('arrow-left', 24, 2.6)}</span></button>
    <button class="dash-btn" data-act="full">${icon('chevron-right', 16, 2.6)}חזרה לדשבורד</button>
  </div>
  <div class="dash"><div class="dash-top" id="dashTop"><div class="grab"></div></div>${dashboard()}</div></div>
  <div class="listpane" id="listpane">${listContent()}</div>
  <div class="tb-bg"></div>${topbar()}
  <button class="fab" data-act="create">${icon('plus', 20, 2.6)}צור קבוצה</button></div>`;
}
/* route / perk / settings sheets */
function sheetHtml() {
  if (!S.sheet) return '';
  const fresh = S.sheetFresh; S.sheetFresh = false;
  let inner = '', short = '';
  if (S.sheet.type === 'route') { inner = routeSheet(); short = ' route'; }
  if (S.sheet.type === 'perk') { inner = perkSheet(); short = ' short hero'; }
  if (S.sheet.type === 'joined') { inner = joinedSheet(); short = ' short'; }
  if (S.sheet.type === 'settings') inner = settingsSheet();
  if (S.sheet.type === 'create') { inner = createSheet(); short = ' tall'; }
  if (S.sheet.type === 'coupon') { inner = couponSheet(); short = ''; }
  if (S.sheet.type === 'person') { inner = personSheet(); short = ' short'; }
  if (S.sheet.type === 'edit') inner = editSheet();
  const noScrim = S.sheet.type === 'route';
  return `${noScrim ? '' : `<div class="scrim" data-act="close-sheet" style="${fresh ? '' : 'animation:none'}"></div>`}<div class="sheet${short}" id="sheet" style="${fresh ? '' : 'animation:none'}"><div class="grab-zone" id="grabZone"><div class="grab"></div></div><div class="in scroll">${inner}</div></div>`;
}
function routeSheet() {
  const r = route(S.sheet.id), all = D.GROUPS.filter(g => g.route === r.id).sort((a, b) => S.mine.includes(b.id) - S.mine.includes(a.id));
  const pf = S.routePace || 'all', gs = all.filter(g => pf === 'all' || g.pace === pf);
  const saved = S.saved.includes(r.id), st = COORDS[r.id][0], live = all.find(g => g.id === nextGroup().id);
  const nav = `https://www.google.com/maps/dir/?api=1&destination=${st[0]},${st[1]}&travelmode=walking`;
  const idx = ['all', ...Object.keys(P)].indexOf(pf);
  return `<div class="sheet-head"><div class="t"><h2>${esc(r.name)}</h2><div class="muted" style="font-size:12px">${esc(r.sub)}</div></div>
      <a class="icon-btn" href="${nav}" target="_blank" rel="noopener" aria-label="ניווט לנקודת ההתחלה">${icon('navigation-2', 20)}</a>
      <button class="icon-btn ${saved ? 'saved' : ''}" data-act="save-route" data-v="${r.id}" aria-label="${saved ? 'שמור במסלולים שלי' : 'שמירה למסלולים שלי'}">${icon(saved ? 'bookmark-check' : 'bookmark', 20)}</button>
      <button class="icon-btn" data-act="close-sheet" aria-label="סגירה">${icon('x', 20, 2.5)}</button></div>
    <div class="stats"><div class="stat"><b class="num">${r.km.toFixed(1)}</b><small>ק״מ</small></div><div class="stat"><b class="num">${minutes(r, 'brisk')}</b><small>דקות</small></div><div class="stat"><b class="num">${r.quiet}%</b><small>שקט</small></div><div class="stat"><b class="num">${r.shade}%</b><small>צל</small></div></div>
    <div class="ends"><span class="ic">${icon('coffee', 16, 2.4)}</span><span style="flex:1">מסתיים ב${esc(r.end)}</span><span class="tag t-gold">הטבת דיגיתל</span></div>
    <div class="rs-split"></div><div class="sec rs-sec"><h3>קבוצות במסלול · ${all.length}</h3><button class="mini-btn" data-act="create" data-v="${r.id}">${icon('plus', 16, 2.6)}קבוצה חדשה</button></div>
    <div class="seg" data-anim style="--n:4;--i:${idx};margin-bottom:12px"><button class="${pf === 'all' ? 'on' : ''}" data-act="rpace" data-v="all">הכל</button>${Object.entries(P).map(([k, p]) => `<button class="${pf === k ? 'on' : ''}" ${all.some(g => g.pace === k) ? `data-act="rpace" data-v="${k}"` : 'disabled style="opacity:.35"'}>${p.short}</button>`).join('')}</div>
    ${gs.map(g => { const pc = P[g.pace], mine = S.mine.includes(g.id); return `<button class="clay-card glist ${mine ? 'mine' : ''}" data-act="open-group" data-v="${g.id}"><div class="gl-row"><b>${esc(g.name)}</b>${mine ? `<span class="tag t-mine">${icon('check', 16, 3)}רשום/ה</span>` : ''}${icon('chevron-left', 16)}</div>
      <div class="gl-meta">${g.day} · ${g.time} · ${g.members.length + (mine ? 1 : 0)}/${g.cap} משתתפים</div>
      <div class="gl-tags"><span class="tag ${pc.cls}">${pc.short}</span>${g.style === 'mix' ? `<span class="tag t-soft">מיקס</span>` : g.ints.map(x => `<span class="tag t-soft">${esc(x)}</span>`).join('')}</div>
      ${avs(g.members, 6)}</button>`; }).join('') || '<p class="muted" style="text-align:center">אין קבוצות בקצב הזה</p>'}`;
}
function editSheet() {
  const m = S.me, k = S.sheet.id;
  const head = t => `<div class="sheet-head"><div class="t"><h2>${t}</h2></div><button class="icon-btn" data-act="close-sheet" aria-label="סגירה">${icon('x', 20, 2.5)}</button></div>`;
  if (k === 'me') return head('שם, גיל ועיסוק') + `<label class="label" for="nm">שם פרטי</label><input id="nm" class="field" value="${esc(ME().name)}">
    <span class="label">גיל</span><div class="stepper"><button class="icon-btn" data-act="age" data-v="-1" aria-label="פחות">${icon('chevron-right')}</button><span class="v num">${m.age}</span><button class="icon-btn" data-act="age" data-v="1" aria-label="יותר">${icon('chevron-left')}</button></div>
    <span class="label">עיסוק</span>${chipList(D.JOBS, m.job, 'job')}<button class="btn btn-primary" style="margin-top:18px" data-act="close-sheet">שמירה</button>`;
  if (k === 'hood') { const loc = m.hoodMode === 'loc', custom = m.hoodMode === 'custom';
    return head('שכונה') + `<button class="clay-card loc ${loc ? 'on' : ''}" data-act="use-loc"><span class="ic">${icon('locate-fixed', 20)}</span><span><b>המיקום שלי</b><small>${loc ? 'זוהה: לב העיר' : 'כבוי'}</small></span><span class="sw"></span></button>
    <div class="chips">${D.HOODS.map(x => `<button class="chip ${!custom && m.hood === x ? 'on' : ''}" data-act="hood" data-v="${esc(x)}">${esc(x)}</button>`).join('')}<button class="chip add ${custom ? 'on' : ''}" data-act="hood-custom">${icon('plus', 16, 2.6)}שכונה אחרת</button></div>
    ${custom ? `<div class="fieldwrap ${hoodValid(m.customHood) ? 'valid' : ''}" id="hoodWrap"><input id="hoodIn" class="field" placeholder="הקלידו שכונה או כתובת" value="${esc(m.customHood)}"><span class="ok">${icon('check', 16, 3)}</span></div><div class="fieldnote" id="hoodNote"></div>` : ''}
    <button class="btn btn-primary" style="margin-top:18px" data-act="close-sheet">שמירה</button>`; }
  return head('תחומי עניין') + `<div style="height:6px"></div>${chipList(D.INTERESTS, m.ints, 'int', true)}<button class="btn btn-primary" style="margin-top:18px" data-act="close-sheet">שמירה</button>`;
}
function personSheet() {
  const p = person(S.sheet.id), fr = D.FRIENDS.some(f => f.id === p.id) || (S.added || []).includes(p.id);
  return `<div class="pcard">${av(p)}<h2>${esc(p.name)}, ${p.age}</h2><div class="muted" style="font-weight:700;font-size:14px">${esc(p.job)}</div>
    <div class="ints" style="justify-content:center;display:flex;gap:6px;margin:12px 0 18px;flex-wrap:wrap">${p.ints.map(x => `<span class="mini-tag ${ME().ints.includes(x) ? 'match' : ''}">${esc(x)}</span>`).join('')}</div>
    ${fr ? `<button class="btn btn-clay" data-act="chat" data-v="${p.id}">${icon('message-circle', 20)}שליחת הודעה</button>` : `<button class="btn btn-primary" data-act="add-friend" data-v="${p.id}">${icon('user-plus', 20)}הוספה לחברים</button>`}</div>`;
}
function joinedSheet() {
  const g = group(S.sheet.id), r = route(g.route);
  return `<div style="text-align:center;padding:6px 4px 4px"><div class="reveal" style="width:84px;height:84px;margin:6px auto 12px;border-radius:28px;background:var(--sage);color:#fff;display:grid;place-items:center;box-shadow:var(--clay)">${icon('check', 32, 3)}</div>
    <h2>נתראה ב${g.day}, ${g.time}</h2><p class="muted" style="margin:8px 0 16px">${esc(r.meet)}. שלחנו לקבוצה שאת/ה מצטרף/ת, ו-<b style="color:var(--ink)">+20 מטבעות</b> על הצטרפות ראשונה.</p>
    <button class="btn btn-primary" data-act="open-group" data-v="${g.id}">לעמוד הקבוצה</button><button class="btn-ghost" style="width:100%;margin-top:6px" data-act="close-sheet">חזרה למפה</button></div>`;
}
function perkSheet() {
  const k = D.PERKS.find(x => x.id === S.sheet.id);
  return `<img class="sheet-hero" src="${k.img}" alt=""><div class="perk-head"><div class="t"><h2>${esc(k.name)}</h2><div class="muted" style="font-weight:700;font-size:14px">${esc(k.area)} · עסק שותף דיגיתל</div></div><button class="icon-btn" data-act="close-sheet" aria-label="סגירה">${icon('x', 20, 2.5)}</button></div>
  <div class="clay-card" style="padding:16px;margin-top:14px;display:flex;align-items:center;gap:12px"><div style="flex:1"><b style="font-size:18px;display:block">${esc(k.what)}</b><div class="muted" style="font-size:12px;font-weight:600">בתוקף 7 ימים מהמימוש</div></div><span class="price"><span class="coin"></span>${k.cost}</span></div>
  <button class="btn btn-primary" style="margin-top:16px" data-act="redeem" data-v="${k.id}" ${S.coins < k.cost ? 'disabled' : ''}>מימוש ב-${k.cost} מטבעות</button>`;
}
function couponSheet() {
  const k = D.PERKS.find(x => x.id === S.sheet.id) || { name: 'הפתעה מדיגיתל', what: S.sheet.what };
  return `<div class="coupon"><span class="tag t-gold">${icon('ticket', 16)} שובר דיגיתל</span><h2 style="margin-top:10px">${esc(k.what)}</h2><div class="muted" style="font-weight:700">${esc(k.name)}</div><div class="qr">${qr(k.name.length)}</div><div class="muted" style="font-size:12px;font-weight:700">הציגו בקופה · קוד ZZ-${(k.name.length * 7919 % 9000 + 1000)}</div>
  <button class="btn btn-clay" style="margin-top:16px" data-act="close-sheet">סגירה</button></div>`;
}
function settingsSheet() {
  return `<div class="sheet-head"><div class="t"><h2>יעד וקצב</h2><div class="muted" style="font-weight:700;font-size:14px">אפשר לשנות בכל רגע</div></div><button class="icon-btn" data-act="close-sheet" aria-label="סגירה">${icon('x', 20, 2.5)}</button></div>
  <span class="label">הקצבים שלי (מסנן את המפה)</span>
  <div style="display:grid;gap:10px">${Object.entries(P).map(([k, p]) => `<button class="opt ${S.me.paces.includes(k) ? 'on' : ''}" data-act="pace" data-v="${k}"><span class="ic" style="background:${p.color};color:#fff">${icon(k === 'jog' ? 'zap' : k === 'brisk' ? 'activity' : 'footprints', 20)}</span><span><b>${p.name}</b><small>${p.spm} צעדים לדקה</small></span>${tick(true)}</button>`).join('')}</div>
  <span class="label">היעד היומי</span>
  <div class="clay-card" style="padding:14px"><div style="display:flex;align-items:center;gap:10px"><div style="flex:1"><b>עלייה הדרגתית אוטומטית</b><div class="muted" style="font-size:14px">+300 בשבוע עד 7,000 צעדים</div></div><span class="tag t-calm">פעיל</span></div>
  <div class="stepper" style="margin-top:12px;justify-content:center"><button class="icon-btn" data-act="goal" data-v="-100" aria-label="פחות">${icon('chevron-right')}</button><span class="v num" id="goalV">${fmt(S.goal)}</span><button class="icon-btn" data-act="goal" data-v="100" aria-label="יותר">${icon('chevron-left')}</button></div></div>
  <span class="label">סגנון קבוצה</span><div class="chips"><button class="chip ${S.me.styles.includes('interest') ? 'on' : ''}" data-act="style" data-v="interest">${icon('sparkles', 16)}תחום עניין</button><button class="chip ${S.me.styles.includes('mix') ? 'on' : ''}" data-act="style" data-v="mix">${icon('shuffle', 16)}מיקס אקראי</button></div>
  <button class="btn btn-primary" style="margin-top:18px" data-act="close-sheet">שמירה</button>`;
}
const TIMES = Array.from({ length: 69 }, (_, i) => { const m = 5 * 60 + i * 15; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; });
const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
function createSheet() {
  const c = S.create || (S.create = { name: '', route: 'nordau', pace: 'brisk', slots: [{ day: 'רביעי', time: '19:00' }] });
  const pi = Object.keys(P).indexOf(c.pace);
  return `<div class="sheet-head"><div class="t"><h2>קבוצה חדשה</h2><div class="muted" style="font-size:12px">מפגש קבוע, פעם או כמה פעמים בשבוע</div></div><button class="icon-btn" data-act="close-sheet" aria-label="סגירה">${icon('x', 20, 2.5)}</button></div>
  <label class="label" for="cg">שם הקבוצה</label><input id="cg" class="field" placeholder="למשל: הליכת ערב בבבלי" value="${esc(c.name)}">
  <span class="label">מסלול</span><div class="chips row" id="routeChips" style="margin:0 -18px;padding:4px 18px 12px">${D.ROUTES.map(r => `<button class="chip ${c.route === r.id ? 'on' : ''}" data-act="c-route" data-v="${r.id}">${esc(r.name)}</button>`).join('')}</div>
  ${(() => { const r = route(c.route); return `<div class="clay-card rprev"><span class="thumb big">${thumb(r.id, P[c.pace].color)}</span><span><b>${esc(r.name)}</b><small>${esc(r.sub)}</small><span class="gl-tags" style="margin-top:6px"><span class="tag t-soft">${r.km.toFixed(1)} ק״מ</span><span class="tag t-soft">${icon('volume-x', 16)}${r.quiet}%</span><span class="tag t-soft">${icon('trees', 16)}${r.shade}%</span></span></span></div>`; })()}
  <span class="label">קצב</span><div class="seg" data-anim style="--n:3;--i:${pi}">${Object.entries(P).map(([k, p]) => `<button class="${c.pace === k ? 'on' : ''}" data-act="c-pace" data-v="${k}">${p.short}</button>`).join('')}</div>
  <span class="label">מתי נפגשים</span>
  ${c.slots.map((sl, i) => `<div class="slot"><label class="pick">${icon('calendar', 16)}<select data-slot-day="${i}" aria-label="יום">${DAYS.map(d => `<option ${sl.day === d ? 'selected' : ''}>${d}</option>`).join('')}</select></label><label class="pick">${icon('clock', 16)}<select data-slot-time="${i}" aria-label="שעה">${TIMES.map(t => `<option ${sl.time === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>${c.slots.length > 1 ? `<button class="icon-btn sm" data-act="c-del" data-v="${i}" aria-label="הסרת מועד">${icon('x', 16, 2.5)}</button>` : ''}</div>`).join('')}
  <button class="chip add" style="margin-top:4px" data-act="c-add">${icon('plus', 16, 2.6)}מועד נוסף בשבוע</button>
  <div class="sheet-cta"><button class="btn btn-primary" data-act="create-go">פתיחת הקבוצה</button></div>`;
}
/* groups tab */
function listContent() {
  let list = rankGroups().filter(g => !S.mine.includes(g.id));
  if (S.q) list = list.filter(g => (g.name + route(g.route).name + g.ints.join(' ')).includes(S.q));
  if (S.paceFilter !== 'all') list = list.filter(g => g.pace === S.paceFilter);
  const sorters = { match: (a, b) => b.match - a.match, near: (a, b) => dist(a) - dist(b), time: (a, b) => a.dayN - b.dayN, pace: (a, b) => 'calm brisk jog'.indexOf(a.pace) - 'calm brisk jog'.indexOf(b.pace) };
  list.sort(sorters[S.sort]);
  const best = rankGroups().filter(g => !S.mine.includes(g.id))[0];
  return `<div class="page-head"><button class="icon-btn" data-act="view" data-v="map" aria-label="חזרה למפה">${icon('chevron-right', 20, 2.5)}</button><h1 style="flex:1">קבוצות הליכה</h1></div>
    <div class="clay-card banner"><svg class="art" viewBox="0 0 100 100"><path d="M5 80C30 75 30 30 55 30s25 40 40 35" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round"/></svg>
      <div class="k">${icon('sparkles', 16)} הכי מתאימה לך</div><h3>${esc(best.name)}</h3><p>${best.day} · ${best.time} · ${best.match}% התאמה</p>
      <div class="row"><button class="btn" data-act="open-group" data-v="${best.id}">לפרטים</button>${avs(best.members, 4)}</div></div>
    <label class="search">${icon('search', 20)}<input id="q" placeholder="חיפוש קבוצה או מסלול" value="${esc(S.q)}"></label>
    <div class="chips row">${[['match', 'הכי מתאים'], ['near', 'הכי קרוב'], ['time', 'לפי יום'], ['pace', 'לפי קצב']].map(([k, l]) => `<button class="chip ${S.sort === k ? 'on' : ''}" data-act="sort" data-v="${k}">${l}</button>`).join('')}</div>
    ${list.map(g => groupCard(g)).join('') || '<p class="muted" style="text-align:center">לא נמצאו קבוצות</p>'}
    <p class="sample">נתוני הדגמה</p>`;
}
/* routes tab */
function routesTab() {
  const seg = S.routesSeg;
  let body;
  if (seg === 'groups') body = S.mine.map(id => groupCard(rankGroups().find(x => x.id === id))).join('') + `<div class="clay-card" style="padding:14px;margin-top:4px;display:flex;gap:12px;align-items:center"><span style="width:42px;height:42px;border-radius:14px;background:var(--ochre-l);color:#8f5a12;display:grid;place-items:center;flex-shrink:0">${icon('trophy', 20)}</span><div style="flex:1"><b>צועדי רוטשילד במקום 2</b><div class="muted" style="font-size:12px;font-weight:600">בהתמדה בין קבוצות לב העיר</div></div></div>`;
  else body = S.saved.map(id => { const r = route(id); return `<button class="clay-card gcard" data-act="open-route" data-v="${r.id}"><span class="thumb">${thumb(r.id, '#118551')}</span><span class="mid"><b>${esc(r.name)}</b><small>${esc(r.sub)}</small><span style="display:flex;gap:6px;flex-wrap:wrap"><span class="tag t-soft">${r.km.toFixed(1)} ק״מ</span><span class="tag t-soft">${icon('volume-x', 16)} ${r.quiet}%</span><span class="tag t-soft">${icon('trees', 16)} ${r.shade}%</span></span></span><span class="side" style="color:var(--terra)">${icon('bookmark-check', 24)}</span></button>`; }).join('') + `<button class="clay-card gcard" data-act="tab" data-v="map" style="justify-content:center;color:var(--terra-d);font-weight:800">${icon('plus', 20, 2.6)} גילוי מסלולים במפה</button>`;
  return `<div class="page scroll"><div class="page-head"><h1>המסלולים שלי</h1></div>
  <div class="seg" data-anim style="--n:2;--i:${seg === 'groups' ? 0 : 1};margin-bottom:16px"><button class="${seg === 'groups' ? 'on' : ''}" data-act="rseg" data-v="groups">הקבוצות שלי</button><button class="${seg === 'saved' ? 'on' : ''}" data-act="rseg" data-v="saved">מסלולים ששמרתי</button></div>${body}</div>`;
}
/* profile tab */
function dashboard() {
  const pct = S.today / S.goal;
  const ramp = [5820, 6100, 6400, 6700, 6900, 7000];
  return `<div class="dash-h"><h2>היום שלי</h2><small>יום ג׳ · 11.12</small></div>
  <div class="clay-card pathcard"><div class="sb-top"><div><b class="num big">${fmt(S.today)}</b><small>/${fmt(S.goal)} צעדים</small></div><span class="pct">${Math.round(pct * 100)}%</span></div>
    ${goalPath(pct)}
    <div class="mrow">${[['footprints', fmt(S.goal - S.today), 'צעדים ליעד'], ['timer', '22', 'דק׳ נמרצות'], ['route', '2.4', 'ק״מ היום']].map(([ic, v, l]) => `<div><span class="mi">${icon(ic, 16)}</span><b class="num">${v}</b><small>${l}</small></div>`).join('')}</div></div>

  <div class="clay-card streak" style="margin-top:14px"><div style="display:flex;align-items:center;gap:10px"><span class="dot-ic" style="background:var(--d-steps)">${icon('flame', 16, 2.4)}</span><b style="flex:1">${S.streak} שבועות ברצף</b></div>
    <div class="weeks">${Array.from({ length: 8 }, (_, i) => `<i class="${i < 3 ? '' : i < 7 ? 'on' : 'now'}">${i >= 3 && i < 7 ? icon('check', 16, 3) : ''}</i>`).join('')}</div></div>
  <div class="grid2" style="margin-top:14px">${[['footprints', '11', 'הליכות קבוצתיות', 'var(--p-brisk)', '#fff'], ['route', '27.6', 'ק״מ החודש', 'var(--p-calm)', '#fff'], ['users', '17', 'אנשים שהכרת', 'var(--soft)', 'var(--ink)'], ['activity', '112', 'צעדים לדקה', 'var(--d-steps)', '#fff']].map(([ic, v, l, bg, c]) => `<div class="clay-card kpi"><span class="ic" style="background:${bg};color:${c}">${icon(ic, 20)}</span><b class="num">${v}</b><small>${l}</small></div>`).join('')}</div>
  <div class="clay-card tip" style="margin-top:14px"><span class="dot-ic lg" style="background:var(--d-steps)">${icon('heart-pulse', 20)}</span><div><b>הטיפ היומי מאיכילוב</b><p>${esc(D.TIPS[0])}</p></div></div>
  <div class="sec"><h3>אתגרים עירוניים</h3></div>
  <div class="clay-card" style="padding:4px 14px">${[['trees', 'שלוש גינות בשבוע', 2, 3, 'var(--d-steps)'], ['map', 'לגלות שכונה חדשה: יפו', 0, 1, 'var(--d-steps)'], ['users', 'הליכה עם קבוצה משכונה אחרת', 1, 1, 'var(--d-steps)'], ['timer', '15 דק׳ ביום, 7 ימים', 5, 7, 'var(--d-steps)']].map(([ic, t, a, b, c]) => `<div class="chal"><span class="dot-ic lg ${a >= b ? 'done' : 'neutral'}">${icon(a >= b ? 'check' : ic, 20)}</span><div class="mid"><b>${t}</b><div class="bar"><i style="width:${Math.max(4, a / b * 100)}%;background:${a >= b ? 'var(--terra)' : c}"></i></div></div><span class="price" style="font-size:14px"><span class="coin"></span>${a >= b ? '✓' : '+40'}</span></div>`).join('')}</div>
  <div class="sec"><h3>דיגיתל</h3></div>
  <button class="clay-card wallet" data-act="tab" data-v="store"><span class="coin"></span><div style="flex:1"><div class="muted" style="font-weight:700;font-size:12px">יתרת מטבעות</div><div class="big num">${fmt(S.coins)}</div></div><span class="tag t-gold">${icon('gift', 16)} לחנות ההטבות</span></button>
  <p class="sample">נתוני הדגמה</p>`;
}
function profilePage() {
  const m = ME();
  return `<div class="page scroll" style="padding-bottom:30px"><div class="page-head"><button class="icon-btn" data-act="back" aria-label="חזרה">${icon('chevron-right', 20, 2.5)}</button><h2 style="flex:1">פרופיל והגדרות</h2></div>
  <div class="hero"><button class="av" data-act="photo" style="background:${m.color}" aria-label="שינוי תמונת פרופיל">${esc(m.name[0])}<span class="cam">${icon('camera', 16)}</span></button><div><h2>${esc(m.name)}, ${m.age}</h2><div class="muted" style="font-weight:700;font-size:14px">${esc(m.job)} · ${esc(m.hoodMode === 'custom' && m.customHood ? m.customHood : m.hood)}</div></div></div>
  <div class="clay-card" style="padding:4px 14px;margin-top:18px">
    <button class="setrow" data-act="friends">${icon('users')}<span>החברים שלי</span><span class="badge">3</span>${icon('chevron-left')}</button>
    <button class="setrow" data-act="settings">${icon('target')}<span>יעד וקצב</span>${icon('chevron-left')}</button>
    <button class="setrow" data-act="edit" data-v="ints">${icon('sparkles')}<span>תחומי עניין</span>${icon('chevron-left')}</button>
    <button class="setrow" data-act="edit" data-v="me">${icon('user')}<span>שם, גיל ועיסוק</span>${icon('chevron-left')}</button>
    <button class="setrow" data-act="edit" data-v="hood">${icon('map-pin')}<span>שכונה</span>${icon('chevron-left')}</button></div>
  <div class="clay-card" style="padding:4px 14px;margin-top:14px">
    <button class="setrow">${icon('watch')}<span>Apple Health</span><span class="tag t-calm">${icon('check', 16, 3)} מסונכרן</span></button>
    <button class="setrow"><span class="coin" style="width:20px;height:20px;font-size:12px"></span><span>דיגיתל</span><span class="tag t-calm">${icon('check', 16, 3)} מחובר</span></button>
    <button class="setrow">${icon('bell')}<span>התראות</span>${icon('chevron-left')}</button></div>
  <div class="clay-card" style="padding:4px 14px;margin-top:14px"><button class="setrow" data-act="restart" style="color:#b0402a">${icon('log-out')}<span>התנתקות</span></button></div></div>`;
}
function friendsPage() {
  return `<div class="page scroll" style="padding-bottom:30px"><div class="page-head"><button class="icon-btn" data-act="back" aria-label="חזרה">${icon('chevron-right', 20, 2.5)}</button><h2 style="flex:1">החברים שלי</h2></div>
  ${D.FRIENDS.map(f => { const p = person(f.id); return `<button class="clay-card friend" data-act="chat" data-v="${p.id}">${av(p)}<span class="who"><b>${esc(p.name)}</b><small>${esc(f.last)}</small></span><span style="display:flex;flex-direction:column;align-items:flex-end;gap:5px"><small class="muted" style="font-size:12px;font-weight:700">${f.t}</small>${f.unread ? `<span class="badge">${f.unread}</span>` : ''}</span></button>`; }).join('')}
  <p class="sample">מוסיפים חברים מתוך עמוד הקבוצה</p></div>`;
}
/* store */
function storePage(asTab) {
  const vs = S.vouchers.map((v, i) => ({ ...v, i, k: D.PERKS.find(x => x.id === v.pid) }));
  return `<div class="page scroll"><div class="page-head">${asTab ? '' : `<button class="icon-btn" data-act="back" aria-label="חזרה">${icon('chevron-right', 20, 2.5)}</button>`}<h1 style="flex:1">הטבות</h1><span class="clay-pill"><span class="coin"></span><span class="num">${fmt(S.coins)}</span></span></div>
  ${vs.length ? `<div class="sec" style="margin-top:4px"><h3>השוברים שלי · ${vs.length}</h3></div><div class="vrow">${vs.map(v => `<button class="clay-card vcard" data-act="voucher" data-v="${v.i}"><img src="${v.k.img}" alt=""><span><b>${esc(v.k.what)}</b><small>${esc(v.k.name)} · ${esc(v.at)}</small></span><span class="vqr">${icon('qr-code', 20)}</span></button>`).join('')}</div>` : ''}
  <div class="clay-card mystery">${giftBox(76)}<div><span class="tag t-gold">הפתעה</span><h3 style="margin-top:8px">קופסת הפתעה</h3><p>כל קופסה שונה: קפה, כרטיס לאירוע עירוני, ולפעמים משהו גדול.</p><button class="btn btn-primary" data-act="mystery">פתיחה · 120 <span class="coin" style="width:18px;height:18px"></span></button></div></div>
  <div class="chips row" style="margin-top:12px">${[['all', 'הכל'], ['food', 'קפה ואוכל'], ['move', 'סטודיו ותנועה'], ['culture', 'תרבות'], ['give', 'תרומה לקהילה']].map(([k, c]) => `<button class="chip ${S.storeCat === k ? 'on' : ''}" data-act="cat" data-v="${k}">${c}</button>`).join('')}</div>
  <div class="pgrid">${D.PERKS.filter(k => S.storeCat === 'all' || k.cat === S.storeCat).map(k => `<button class="clay-card pcard3" data-act="perk" data-v="${k.id}"><img src="${k.img}" alt=""><span class="pb"><b>${esc(k.what)}</b><small>${esc(k.name)}</small><span class="price"><span class="coin"></span>${k.cost}</span></span></button>`).join('')}
  ${S.storeCat === 'all' || S.storeCat === 'give' ? `<button class="clay-card pcard3" data-act="donate"><img src="img/garden.jpg" alt=""><span class="pb"><b>תרומה לגינה קהילתית</b><small>שכונת שפירא</small><span class="price"><span class="coin"></span>50</span></span></button>` : ''}</div>
  <p class="sample">עסקים לדוגמה</p></div>`;
}
/* chat */
function chatPage() {
  if (S.push.type === 'gchat') {
    const g = group(S.push.id), chat = (D.CHAT[g.id] || []).concat(S.chatExtra[g.id] || []);
    return `<div class="page" style="display:flex;flex-direction:column;padding-bottom:20px"><div class="page-head"><button class="icon-btn" data-act="back-group" data-v="${g.id}" aria-label="חזרה">${icon('chevron-right', 20, 2.5)}</button><div style="flex:1"><b style="font-size:18px">${esc(g.name)}</b><div class="muted" style="font-size:12px;font-weight:700">צ׳אט קבוצה · ${g.members.length + 1} משתתפים</div></div></div>
    <div class="clay-card chat scroll" style="flex:1" id="chatBox">${chat.map(([w, t]) => msg(w, t)).join('')}</div>
    <form class="compose" data-form="gchat" data-v="${g.id}"><input id="chatIn" placeholder="כתבו לקבוצה…" autocomplete="off"><button aria-label="שליחה">${icon('send', 20)}</button></form></div>`;
  }
  const p = person(S.push.id), f = D.FRIENDS.find(x => x.id === p.id);
  const msgs = [[p.id, 'היי! היה כיף ביום שלישי'], ['me', 'ממש! הקצב הנמרץ עשה לי טוב'], [p.id, f ? f.last : 'נתראה בהליכה הבאה']];
  return `<div class="page" style="display:flex;flex-direction:column;padding-bottom:20px"><div class="page-head"><button class="icon-btn" data-act="friends" aria-label="חזרה">${icon('chevron-right', 20, 2.5)}</button>${av(p)}<div style="flex:1"><b>${esc(p.name)}</b><div class="muted" style="font-size:12px;font-weight:700">${esc(p.job)}</div></div></div>
  <div class="clay-card chat scroll" style="flex:1" id="chatBox">${msgs.map(([w, t]) => msg(w, t)).join('')}</div>
  <form class="compose" data-form="chat"><input id="chatIn" placeholder="הודעה…" autocomplete="off"><button aria-label="שליחה">${icon('send', 20)}</button></form></div>`;
}
function msg(w, t) { const p = w === 'me' ? ME() : person(w); return `<div class="msg ${w === 'me' ? 'mine' : ''}">${av(p)}<div class="bubble">${w === 'me' ? '' : `<small>${esc(p.name)}</small>`}${esc(t)}</div></div>`; }

/* group page */
function groupPage() {
  const g = group(S.push.id), r = route(g.route), pc = P[g.pace], mine = S.mine.includes(g.id);
  const open = g.id === 'g1';
  const mem = [...(mine ? ['me'] : []), ...g.members];
  return `<div class="gp-map"><div class="map-slot-host" style="position:absolute;inset:0"></div><button class="icon-btn back" data-act="back" aria-label="חזרה">${icon('chevron-right', 20, 2.5)}</button>
    ${mine ? `<button class="icon-btn chatb" data-act="gchat" data-v="${g.id}" aria-label="צ׳אט הקבוצה">${icon('message-circle', 20)}<span class="badge">${(D.CHAT[g.id] || []).length}</span></button>` : ''}<button class="icon-btn share" aria-label="שיתוף">${icon('share-2', 20)}</button></div>
  <div class="gp-body scroll">
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="tag ${pc.cls}">${pc.name}</span>${g.style === 'mix' ? `<span class="tag t-soft">${icon('shuffle', 16)} מיקס אקראי</span>` : `<span class="tag t-soft">${icon('sparkles', 16)} ${esc(g.ints.join(' · '))}</span>`}</div>
    <h1 style="margin-top:10px">${esc(g.name)}</h1>
    <div class="meet-row" style="margin-top:8px">${icon('calendar')}כל יום ${g.day} · ${g.time} · ${minutes(r, g.pace)} דק׳ · ${r.km.toFixed(1)} ק״מ</div>
    <div class="meet-row">${icon('map-pin')}${esc(r.meet)}</div>
    ${mine ? (open ? `<button class="clay-card enter" data-act="live" data-v="${g.id}"><span class="ic">${icon('play', 24, 2.4)}</span><span style="flex:1"><b>כניסה להליכה</b><small>פתוח עכשיו · יוצאים ב-${g.time}</small></span>${icon('chevron-left', 24)}</button>`
      : `<div class="clay-card enter locked"><span class="ic">${icon('lock', 24)}</span><span style="flex:1"><b>כניסה להליכה</b><small>תיפתח ביום ${g.day} ב-${minus10(g.time)}</small></span></div>`)
      : `<button class="btn btn-primary" style="margin-top:16px" data-act="join" data-v="${g.id}">אני מגיע/ה</button>`}
    <div class="ends"><span class="ic">${icon('gift', 20, 2.4)}</span><span style="flex:1">מסיימים ב${esc(r.end)}</span><span class="tag t-gold">הפתעת דיגיתל</span></div>
    <div class="sec"><h3>המפגשים הבאים</h3></div>
    <div class="dates">${nextDates(g).map((d, i) => `<div class="date ${i === 0 ? 'on' : ''}"><b class="num">${d[0]}</b><small>${d[1]}</small></div>`).join('')}</div>
    <div class="sec"><h3>משתתפים · ${mem.length}/${g.cap}</h3><span class="muted" style="font-size:12px;font-weight:700">לחיצה להוספת חבר/ה</span></div>
    <div class="clay-card" style="padding:4px 14px">${mem.map(id => { const p = id === 'me' ? ME() : person(id); const fr = D.FRIENDS.some(f => f.id === id) || (S.added || []).includes(id); return id === 'me' ? `<div class="person">${av(p)}<div class="who"><b>${esc(p.name)} (את/ה)</b><small>${esc(p.job)}</small></div></div>` : `<button class="person tap" data-act="person" data-v="${id}">${av(p)}<div class="who"><b>${esc(p.name)}</b><small>${esc(p.job)}</small></div>${fr ? `<span class="tag t-calm">${icon('check', 16, 3)} חבר/ה</span>` : `<span class="tag t-soft">${icon('user-plus', 16)}</span>`}</button>`; }).join('')}</div>
  </div>`;
}
const minus10 = t => { const [h, m] = t.split(':').map(Number); const x = h * 60 + m - 10; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
const dist = g => { const s = COORDS[g.route] ? COORDS[g.route][0] : route(g.route).wps[0]; return Math.hypot(s[0] - ME_POS[0], (s[1] - ME_POS[1]) * .85); };
function nextDates(g) { const base = new Date(2026, 11, 8); const out = []; for (let i = 0; out.length < 5 && i < 60; i++) { const d = new Date(base); d.setDate(base.getDate() + i); if (d.getDay() === g.dayN) out.push([d.getDate(), ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'][d.getDay()] + ' ' + (d.getMonth() + 1) + '/' + String(d.getFullYear()).slice(2)]); } return out; }

/* ---------- live walk ---------- */
let LIVE = null;
function liveScreen() {
  const g = group(S.push.id), pc = P[g.pace], r = route(g.route);
  const here = g.members.slice(0, 6);
  return `<section class="screen live ready" id="liveScr"><div class="map-slot-host" style="position:absolute;inset:0"></div>
  <div class="clay-card lv-top"><span class="ic" style="background:${pc.color}">${icon('footprints', 24)}</span><div style="flex:1"><b>${esc(g.name)}<span class="lv-state"> · חי</span></b><small id="lvNext">נקודת מפגש: ${esc(r.meet)}</small><div class="lv-prog"><i id="lvProg"></i></div></div><button class="icon-btn" data-act="live-exit" aria-label="יציאה מההליכה">${icon('x', 20, 2.5)}</button></div>
  <div id="iceHost"></div>
  <div class="clay-card lv-panel">
    <div class="lv-ready"><div class="sb-top"><div><b class="big num" style="font-size:var(--fs-3)">מוכנים לצאת?</b><small style="display:block;margin:4px 0 0">${here.length} מתוך ${g.members.length + 1} כבר בנקודת המפגש</small></div><span class="tag ${pc.cls}">${pc.name}</span></div>
      <div class="team">${[['me'], ...here.map(x => [x])].map(([id]) => { const p = id === 'me' ? ME() : person(id); return `<div class="mate"><div class="rg">${av(p)}</div><small>${id === 'me' ? 'את/ה' : esc(p.name)}</small></div>`; }).join('')}</div>
      <div class="lv-meta"><span>${icon('route', 16)}${r.km.toFixed(1)} ק״מ</span><span>${icon('timer', 16)}~${minutes(r, g.pace)} דק׳</span><span>${icon('coffee', 16)}${esc(r.end)}</span></div>
      <button class="btn btn-primary" data-act="live-start">${icon('play', 20, 2.4)}התחלת הליכה</button></div>
    <div class="lv-run">
    <div class="lv-main"><div class="lv-steps"><b id="lvSteps">0</b><small>הצעדים שלי בהליכה</small></div><div class="lv-side"><b id="lvTime">00:00</b><small>זמן</small><b id="lvKm" style="margin-top:8px">0.0</b><small>ק״מ</small></div></div>
    <div class="pace-meter"><div class="row"><span>זיהוי קצב</span><span id="lvPace" style="color:${pc.color}">— צעדים לדקה</span></div><div class="pm-track"><i id="lvKnob" style="inset-inline-start:50%"></i></div><div class="pm-l"><span>נינוחה</span><span>נמרצת</span><span>ריצה קלה</span></div></div>
    <div class="team" id="lvTeam"></div>
    <div class="shared"><span>${icon('users', 16)} מונה משותף לקבוצה</span><b class="num" id="lvShared">0</b></div>
    <div class="lv-ctl"><button class="btn btn-clay" data-act="live-pause" id="lvPauseBtn">${icon('pause', 20)}<span>הפסקה</span></button><button class="btn btn-primary" data-act="end-live">${icon('flag', 20)}סיום הליכה</button></div>
    </div>
  </div></section>`;
}
function liveScene() {
  const g = group(S.push.id), cs = COORDS[g.route];
  MAP.setRoutes([{ coords: cs, color: 0xdcd5c9, halo: 0xcfc7ba, width: .5, fixed: true, still: true }]);
  const meM = meEl();
  const mates = g.members.slice(0, 6).map((id, i) => { const p = person(id); const e = pinEl(esc(p.name[0]), 'av walker'); e.style.background = p.color; return { id, e, off: (i % 3 - 1) * 0.006 + (i > 2 ? -0.004 : 0.003) }; });
  MAP.setMarkers([...mates.map(m => ({ ...ll(cs[0]), el: m.e, anchor: 'center' })), { ...ll(cs[0]), el: meM, anchor: 'center' }, { ...ll(cs.at(-1)), el: pinEl(icon('coffee', 16, 2.4), 'flag-end'), anchor: 'center' }]);
  // cumulative distances
  const cum = [0]; for (let i = 1; i < cs.length; i++) { const a = TLVMap.proj(...cs[i - 1]), b = TLVMap.proj(...cs[i]); cum.push(cum[i - 1] + Math.hypot(a.x - b.x, a.z - b.z) * 40); }
  const total = cum.at(-1);
  const at = d => { d = Math.max(0, Math.min(total, d)); let i = 1; while (i < cum.length - 1 && cum[i] < d) i++; const t = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return [cs[i - 1][0] + (cs[i][0] - cs[i - 1][0]) * t, cs[i - 1][1] + (cs[i][1] - cs[i - 1][1]) * t, i]; };
  { const a0 = TLVMap.proj(...cs[0]), a1 = TLVMap.proj(...cs[Math.min(8, cs.length - 1)]); MAP.view({ lat: cs[0][0], lng: cs[0][1], dist: 70, tilt: .85, bear: Math.atan2(a0.x - a1.x, a0.z - a1.z) }); }
  if (LIVE) clearInterval(LIVE.timer);
  const pace = P[g.pace];
  const L = LIVE = { g, d: 0, steps: 0, el: 0, started: false, paused: false, shared: 0, ice: 0, done: false };
  const SPEED = 30; // demo time compression
  let lastRoute = -1;
  L.timer = setInterval(() => {
    if (!S.push || S.push.type !== 'live') return clearInterval(L.timer);
    if (!L.started || L.paused) return; L.el += .25; const el = L.el, sim = el * SPEED;
    const spm = Math.round(pace.lo + (pace.hi - pace.lo) * (.55 + .2 * Math.sin(el * .7)));
    L.d = Math.min(total, sim * pace.kmh / 3.6);
    L.steps = Math.round(sim / 60 * spm);
    L.shared = 38420 + Math.round(L.steps * 7.6);
    const [la, ln, idx] = at(L.d);
    MAP.moveMarker(meM, la, ln);
    mates.forEach((m, i) => { const q = at(L.d - 12 - i * 9 + Math.sin(el + i) * 6); MAP.moveMarker(m.e, q[0] + m.off * .02, q[1] + m.off * .02); });
    // walked part drawn in pace colour
    const k = Math.floor(idx / 2);
    if (k !== lastRoute) { lastRoute = k; MAP.setRoutes([{ coords: cs, color: 0xdcd5c9, halo: 0xcfc7ba, width: .5, fixed: true, still: true }, { coords: cs.slice(0, idx).concat([[la, ln]]), color: hex(pace.color), width: .56, fixed: true, still: true }]); }
    // camera follows ahead
    const ah = at(L.d + 120); const bear = Math.atan2(TLVMap.proj(la, ln).x - TLVMap.proj(ah[0], ah[1]).x, TLVMap.proj(la, ln).z - TLVMap.proj(ah[0], ah[1]).z);
    const bh = at(L.d - 75); MAP.view({ lat: bh[0], lng: bh[1], dist: 58, tilt: .9, bear });
    const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
    set('lvSteps', fmt(L.steps)); set('lvKm', (L.d / 1000).toFixed(2)); set('lvShared', fmt(L.shared));
    const mm = Math.floor(sim / 60), ss = Math.floor(sim % 60); set('lvTime', `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`);
    set('lvPace', `${spm} צעדים לדקה · ${pace.short} ✓`);
    const pos = Math.min(98, Math.max(2, (spm - 80) / 90 * 100)); const kn = document.getElementById('lvKnob'); if (kn) kn.style.insetInlineStart = pos + '%';
    const pr = document.getElementById('lvProg'); if (pr) pr.style.width = (L.d / total * 100) + '%';
    set('lvNext', L.d < 60 ? 'יוצאים מ' + route(g.route).meet.split(',')[0] : L.d > total - 80 ? 'כמעט שם: ' + route(g.route).end : `עוד ${((total - L.d) / 1000).toFixed(1)} ק״מ · ${route(g.route).end}`);
    const team = document.getElementById('lvTeam');
    if (team) team.innerHTML = [['me', 1], ...g.members.slice(0, 6).map((id, i) => [id, .7 + i * .04])].map(([id, f]) => { const p = id === 'me' ? ME() : person(id); const pct = Math.min(1, ((id === 'me' ? S.today : 4200 + id.length * 300) + L.steps * f) / (id === 'me' ? S.goal : 6000 + (id.charCodeAt(1) % 5) * 200)); return `<div class="mate"><div class="rg">${ring(pct, 48, 4, pct >= 1 ? '#5d735e' : P[g.pace].color)}${av(p)}</div><small>${id === 'me' ? 'את/ה' : esc(p.name)} · ${Math.round(pct * 100)}%</small></div>`; }).join('');
    if (!L.ice && el > 5) { L.ice = 1; showIce(0); }
    if (L.d >= total && !L.done) { L.done = true; setTimeout(() => finishWalk(), 900); }
  }, 250);
}
function showIce(i) {
  const h = document.getElementById('iceHost'); if (!h) return;
  clearTimeout(S._iceT); S._iceT = setTimeout(() => { const c = h.querySelector('.ice'); if (c) { c.classList.add('out'); setTimeout(() => { if (h.contains(c)) h.innerHTML = ''; }, 420); } }, 2600);
  h.innerHTML = `<div class="clay-card ice"><div class="k">${icon('message-circle', 16)} שאלת שבירת קרח · לא חובה</div><p>${esc(D.ICEBREAKERS[i % D.ICEBREAKERS.length])}</p><div class="row"><button class="btn btn-clay" data-act="ice-next" data-v="${i + 1}">שאלה אחרת</button><button class="btn btn-primary" data-act="ice-close">יאללה, מדברים</button></div></div>`;
}
function finishWalk() {
  const L = LIVE; if (!L) return; clearInterval(L.timer);
  S.lastWalk = { steps: L.steps, km: L.d / 1000, g: L.g.id, min: Math.round(L.d / (P[L.g.pace].kmh / 3.6) / 60) };
  S.today += L.steps; S.coins += 60;
  S.push = { type: 'finish' }; render(); sceneFor();
}
function finishScreen() {
  const w = S.lastWalk || { steps: 3200, km: 2.4, min: 27, g: 'g1' };
  const coins = Array.from({ length: 12 }, (_, i) => { const a = i / 12 * Math.PI * 2; return `<span class="c coin" style="translate:${Math.cos(a) * 100}px ${Math.sin(a) * 100}px;animation-delay:${200 + i * 40}ms;--a:${a}"></span>`; }).join('');
  const goalHit = S.today >= S.goal;
  return `<section class="screen finish"><h1>כל הכבוד!</h1><p class="muted" style="margin:6px 0 0;font-weight:700">${esc(group(w.g).name)} · הגעתם ל${esc(route(group(w.g).route).end)}</p>
  <div class="burst">${coins}<div class="bigcoin">+60</div></div>
  <div class="sumgrid"><div class="stat"><b class="num">${fmt(w.steps)}</b><small>צעדים</small></div><div class="stat"><b class="num">${w.km.toFixed(1)}</b><small>ק״מ</small></div><div class="stat"><b class="num">${w.min}</b><small>דקות</small></div></div>
  <div class="clay-card" style="padding:12px 14px;width:100%;display:flex;align-items:center;gap:10px;text-align:start"><span style="color:${goalHit ? 'var(--sage)' : 'var(--terra)'}">${icon(goalHit ? 'target' : 'activity', 24)}</span><b style="flex:1;font-size:14px">${goalHit ? 'סגרת את היעד היומי!' : 'התקרבת ליעד היומי'} ${fmt(S.today)}/${fmt(S.goal)}</b><span class="tag t-calm">${icon('flame', 16)} ${S.streak + 1} שבועות</span></div>
  <div id="giftHost" style="width:100%;margin-top:14px"><button class="clay-card gift" data-act="open-gift">${giftBox(64)}<span style="flex:1"><span class="tag t-gold">הפתעה מדיגיתל</span><b style="display:block;font-size:18px;margin-top:6px">משהו מחכה לך בסוף המסלול</b><small class="muted" style="font-weight:700">לחצו לפתיחה</small></span></button></div>
  <div style="flex:1"></div><button class="btn btn-primary" data-act="finish-done">חזרה למפה</button></section>`;
}

/* ---------- toasts ---------- */
function toast(html, cls = '', ms = 5200, act) {
  const ph = $('.phone'); const t = document.createElement('div'); t.className = 'clay-card toast ' + cls; t.innerHTML = html;
  if (act) { t.style.cursor = 'pointer'; t.addEventListener('click', () => { t.remove(); act(); }); }
  ph.appendChild(t); setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 450); }, ms);
}
function homeToasts() {
  if (S.toastShown) return; S.toastShown = true;
  setTimeout(() => { if (S.screen === 'app' && S.tab === 'map' && !S.push && !S.sheet) toast(`<span class="ic">${icon('coffee', 24)}</span><span><b>דיגיתל · 180 מ׳ ממך</b><small>1+1 על מאפה בוקר במאפיית הכרמל, רק למי שמגיע ברגל</small></span>`, '', 5200, () => openPerk('k2')); }, 2200);
  setTimeout(() => { if (S.screen === 'app' && !S.push) toast(`<span class="ic">${icon('footprints', 24)}</span><span><b>צועדי רוטשילד יוצאים בעוד 8 דק׳</b><small>הכניסה להליכה פתוחה. נכנסים ללייב?</small></span>`, 'live', 6500, () => { S.push = { type: 'live', id: 'g1' }; S.sheet = null; render(); sceneFor(); }); }, 9500);
}

/* ---------- actions ---------- */
function openRoute(rid, gid) { S.routePace = 'all'; S.tab = 'map'; S.push = null; S.filterOpen = false; const h = $('#home'); if (h) h.scrollTop = 0; S.selRoute = rid; S.selGroup = gid || (D.GROUPS.find(g => g.route === rid && S.mine.includes(g.id)) || D.GROUPS.find(g => g.route === rid)).id; S.sheet = { type: 'route', id: rid }; S.sheetFresh = true; render(); sceneFor(); }
function slideBack(fn) { const w = $('.pushwrap'); if (w && S.push) { w.classList.remove('slide-in'); w.classList.add('slide-out'); setTimeout(fn, 300); } else fn(); }
function openPerk(id) { S.sheet = { type: 'perk', id }; S.sheetFresh = true; render(); }
function closeSheet() { const was = S.sheet && S.sheet.type; S.sheet = null; if (was === 'route' || was === 'joined') { S.selRoute = null; S.selGroup = null; } render(); if (S.tab === 'map' && !S.push) sceneFor(); }
const A = {
  'ob-start': () => go('ob-about'),
  skip: () => { S.me.name = S.me.name || 'נועה'; S.me.health = 'apple'; S.me.digitel = true; enterApp(); },
  'ob-back': () => { const i = OB.indexOf(S.screen); go(i > 0 ? OB[i - 1] : 'boarding'); },
  'ob-next': () => { const i = OB.indexOf(S.screen); go(OB[i + 1]); },
  'ob-done': () => { S.obJoin.forEach(id => { if (!S.mine.includes(id)) S.mine.push(id); }); S.screen = 'later'; render(); setTimeout(enterApp, 1500); },
  age: v => { S.me.age = Math.min(40, Math.max(18, S.me.age + +v)); const e = $('.stepper .v'); if (e) e.textContent = S.me.age; },
  job: v => { S.me.job = v; render(); },
  hood: v => { S.me.hood = v; S.me.hoodMode = v === 'לב העיר' && S.me.hoodMode === 'loc' ? 'loc' : 'chip'; render(); },
  'use-loc': () => { if (S.me.hoodMode === 'loc') S.me.hoodMode = 'chip'; else { S.me.hoodMode = 'loc'; S.me.hood = 'לב העיר'; } render(); },
  'hood-custom': () => { S.me.hoodMode = 'custom'; render(); const h = $('#hoodIn'); if (h) h.focus(); },
  info: v => { S.info = S.info === v ? null : v; render(); },
  int: v => { const a = S.me.ints; a.includes(v) ? a.splice(a.indexOf(v), 1) : a.push(v); render(); },
  pace: v => { const a = S.me.paces; a.includes(v) ? (a.length > 1 && a.splice(a.indexOf(v), 1)) : a.push(v); render(); },
  style: v => { const a = S.me.styles; a.includes(v) ? a.splice(a.indexOf(v), 1) : a.push(v); render(); },
  health: v => { S.me.health = S.me.health === v ? '' : v; render(); },
  digitel: () => { S.me.digitel = !S.me.digitel; render(); },
  tab: v => { S.tab = v; S.push = null; S.sheet = null; S.selRoute = null; S.filterOpen = false; render(); sceneFor(); },
  profile: () => { S.sheet = null; S.push = { type: 'profile' }; S.slide = 1; render(); },
  friends: () => { const from = S.push && S.push.type; const go = () => { S.sheet = null; S.push = { type: 'friends' }; S.slide = from === 'chat' ? 0 : 1; render(); }; from === 'chat' ? slideBack(go) : go(); },
  search: () => A.view('list'),
  view: v => { const L = v === 'list'; if (L === !!S.listMode) return; S.listMode = L; S.filterOpen = false; const w = $('#hwrap'); if (w) { w.classList.toggle('list', L); $('#vseg').querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', (i === 1) === L)); const fp = $('.fpop'); if (fp) fp.remove(); } else render(); },
  north: () => MAP && MAP.view({ bear: 0 }),
  filter: () => { S.filterOpen = !S.filterOpen; render(); },
  tilt: () => { S.tiltI = (S.tiltI + 1) % 3; MAP && MAP.view({ tilt: [.35, .82, 1.2][S.tiltI] }); },
  gchat: v => { S.push = { type: 'gchat', id: v }; S.slide = 1; render(); },
  'back-group': v => slideBack(() => { S.push = { type: 'group', id: v }; render(); sceneFor(); }),
  person: v => { S.sheet = { type: 'person', id: v }; S.sheetFresh = true; render(); },
  pf: v => { S.paceFilter = v; S.filterOpen = false; const c = v === 'all' ? null : D.GROUPS.filter(g => g.pace === v).sort((a, b) => dist(a) - dist(b))[0]; S.focus = c ? c.route : null; render(); if (!S.push) sceneFor(); },
  noop: () => {},
  full: () => { S.mapFull = !S.mapFull; const h = $('#home'); if (h) h.scrollTo({ top: 0, behavior: 'smooth' }); const w = $('#hwrap'); if (w) w.classList.toggle('full', S.mapFull); else render(); },
  'ob-join': v => { const a = S.obJoin; a.includes(v) ? a.splice(a.indexOf(v), 1) : a.push(v); render(); },
  cat: v => { S.storeCat = v; render(); },
  edit: v => { S.sheet = { type: 'edit', id: v }; S.sheetFresh = true; render(); },
  perks: () => { S.showPerks = !S.showPerks; S.filterOpen = false; render(); sceneFor(); },
  locate: () => (S.focus = null, MAP) && MAP.view({ lat: ME_POS[0] - .0022, lng: ME_POS[1] + .0004, dist: 78 }),
  'open-route': (v, el) => openRoute(v, el.dataset.g || null),
  'pick-group': v => { S.selGroup = v; render(); sceneFor(); },
  rpace: v => { S.routePace = v; const g = D.GROUPS.find(x => x.route === S.selRoute && (v === 'all' || x.pace === v)); if (g) S.selGroup = g.id; render(); sceneFor(); },
  'close-sheet': closeSheet,
  join: v => { if (!S.mine.includes(v)) S.mine.push(v); S.coins += 20; S.sheet = { type: 'joined', id: v }; S.sheetFresh = true; render(); },
  'save-route': v => { const a = S.saved, had = a.includes(v); had ? a.splice(a.indexOf(v), 1) : a.push(v); render(); toast(`<span class="ic" style="background:var(--terra-l);color:var(--terra-d)">${icon(had ? 'bookmark' : 'bookmark-check', 20)}</span><span><b>${had ? 'המסלול הוסר' : 'המסלול נשמר'}</b><small>${had ? 'הוסר מהמסלולים שלי' : 'אפשר למצוא אותו ב״המסלולים שלי״'}</small></span>`, '', 2600); },
  'open-group': v => { S.sheet = null; S.selRoute = null; S.push = { type: 'group', id: v }; S.slide = 1; render(); sceneFor(); },
  back: () => slideBack(() => { S.push = null; render(); sceneFor(); }),
  store: () => { S.sheet = null; S.push = null; S.tab = 'store'; render(); },
  perk: v => openPerk(v),
  redeem: v => { const k = D.PERKS.find(x => x.id === v); S.coins -= k.cost; S.vouchers.unshift({ pid: v, at: 'מומש עכשיו' }); S.sheet = { type: 'coupon', id: v }; S.sheetFresh = true; render(); },
  mystery: () => { if (S.coins < 120) return; S.coins -= 120; S.sheet = { type: 'coupon', id: 'x', what: 'כרטיס זוגי להופעה בפארק' }; S.sheetFresh = true; render(); },
  donate: () => { S.coins -= 50; render(); toast(`<span class="ic" style="background:var(--sage-l);color:var(--sage-d)">${icon('heart-pulse', 24)}</span><span><b>תודה!</b><small>50 מטבעות הועברו לגינה הקהילתית בשפירא</small></span>`); },
  gseg: v => { S.groupsSeg = v; render(); },
  rseg: v => { S.routesSeg = v; render(); },
  sort: v => { S.sort = v; render(); },
  chat: v => { S.sheet = null; S.push = { type: 'chat', id: v }; S.slide = 1; render(); },
  'add-friend': v => { (S.added = S.added || []).push(v); S.sheet = null; render(); toast(`<span class="ic" style="background:var(--terra-l);color:var(--terra)">${icon('user-plus', 24)}</span><span><b>בקשת חברות נשלחה</b><small>ל${esc(person(v).name)}</small></span>`); },
  create: v => { S.create = null; createSheet(); if (v) S.create.route = v; S.sheet = { type: 'create' }; S.sheetFresh = true; render(); },
  'c-route': v => { S.create.route = v; render(); }, 'c-pace': v => { S.create.pace = v; render(); }, 'c-add': () => { S.create.slots.push({ day: 'ראשון', time: '07:30' }); render(); }, 'c-del': v => { S.create.slots.splice(+v, 1); render(); },
  'create-go': () => {
    const c = S.create, id = 'g' + (D.GROUPS.length + 1);
    D.GROUPS.push({ id, name: c.name.trim() || 'הקבוצה החדשה שלי', route: c.route, pace: c.pace, day: c.slots.map(x => x.day).join(' ו'), dayN: DAYS.indexOf(c.slots[0].day), time: c.slots[0].time, style: S.me.styles[0] || 'mix', ints: S.me.ints.slice(0, 2), members: [], cap: 12, match: 100 });
    S.mine.push(id); S.create = null; S.sheet = null; S.push = { type: 'group', id }; render(); sceneFor();
  },
  settings: () => { S.sheet = { type: 'settings' }; S.sheetFresh = true; render(); },
  goal: v => { S.goal = Math.max(3000, Math.min(12000, S.goal + +v)); const e = $('#goalV'); if (e) e.textContent = fmt(S.goal); },
  photo: () => { const i = D.COLORS.indexOf(S.me.color); S.me.color = D.COLORS[(i + 1) % D.COLORS.length]; render(); },
  live: v => { S.push = { type: 'live', id: v }; render(); sceneFor(); },
  'ice-next': v => { clearTimeout(S._iceT); const h = $('#iceHost'); if (h) h.innerHTML = `<div class="clay-card ice"><div class="k">${icon('message-circle', 16)} שאלת שבירת קרח</div><p>${esc(D.ICEBREAKERS[+v % D.ICEBREAKERS.length])}</p><div class="row"><button class="btn btn-clay" data-act="ice-next" data-v="${+v + 1}">שאלה אחרת</button><button class="btn btn-primary" data-act="ice-close">יאללה, מדברים</button></div></div>`; },
  'ice-close': () => { clearTimeout(S._iceT); const h = $('#iceHost'); if (h) h.innerHTML = ''; },
  'end-live': () => { if (LIVE) { LIVE.done = true; finishWalk(); } },
  'live-start': () => { if (!LIVE) return; LIVE.started = true; $('#liveScr').classList.remove('ready'); },
  'live-pause': () => { if (!LIVE) return; LIVE.paused = !LIVE.paused; const b = $('#lvPauseBtn'); b.innerHTML = LIVE.paused ? icon('play', 20) + '<span>המשך</span>' : icon('pause', 20) + '<span>הפסקה</span>'; $('#liveScr').classList.toggle('paused', LIVE.paused); },
  'live-exit': () => { const id = LIVE && LIVE.g.id; if (LIVE) { clearInterval(LIVE.timer); LIVE = null; } S.push = { type: 'group', id: id || 'g1' }; render(); sceneFor(); },
  'open-gift': () => { if (!S.vouchers.some(v => v.gift)) S.vouchers.unshift({ pid: 'k1', gift: true, at: 'הפתעה מההליכה היום' }); $('#giftHost').innerHTML = `<div class="clay-card gift reveal"><img class="gift-img" src="img/coffee1.jpg" alt=""><span style="flex:1;text-align:start"><b style="display:block;font-size:18px">קפה הפוך עלינו</b><small class="muted">בקפה שדרה, כאן בסוף המסלול</small><button class="mini-btn" style="margin-top:8px" data-act="voucher" data-v="0">${icon('ticket', 16)}לשובר שלי</button></span></div>`; },
  voucher: v => { const vc = S.vouchers[+v]; S.push = null; S.tab = 'store'; S.sheet = { type: 'coupon', id: vc.pid }; S.sheetFresh = true; render(); },
  restart: () => location.reload(),
  'finish-done': () => { S.push = null; S.tab = 'map'; render(); sceneFor(); }
};
function enterApp() { S.screen = 'app'; S.tab = 'map'; S.push = null; render(); sceneFor(); homeToasts(); }

/* ---------- events ---------- */
function after() {
  const sl = $('#slides');
  if (sl) sl.addEventListener('scroll', () => { const i = Math.round(Math.abs(sl.scrollLeft) / sl.clientWidth); if (i !== S.slide) { S.slide = i; document.querySelectorAll('.dots i').forEach((d, k) => d.classList.toggle('on', k === i)); } }, { passive: true });
  const nm = $('#nm'); if (nm) nm.addEventListener('input', () => { S.me.name = nm.value; $('#nextBtn').disabled = !nm.value.trim(); });
  const q = $('#q'); if (q) q.addEventListener('input', () => { S.q = q.value.trim(); clearTimeout(S._qt); S._qt = setTimeout(() => { const pos = q.selectionStart; render(); const q2 = $('#q'); q2.focus(); q2.setSelectionRange(pos, pos); }, 350); });
  const hi = $('#hoodIn'); if (hi) hi.addEventListener('input', () => { S.me.customHood = hi.value; const ok = hoodValid(hi.value); $('#hoodWrap').classList.toggle('valid', ok); const n = $('#hoodNote'); if (n) n.textContent = ok ? 'נקלט: ' + hi.value.trim() + ', תל אביב-יפו' : ''; const nb = $('.ob-foot .btn-primary'); if (nb) nb.disabled = !ok; });
  const rc = $('#routeChips .chip.on'); if (rc) rc.scrollIntoView({ inline: 'center', block: 'nearest' });
  const gz = $('#grabZone'), sh = $('#sheet');
  if (gz && sh) { let y0 = null, dy = 0; gz.addEventListener('pointerdown', e => { y0 = e.clientY; dy = 0; gz.setPointerCapture(e.pointerId); sh.style.transition = 'none'; });
    gz.addEventListener('pointermove', e => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); sh.style.transform = `translateY(${dy}px)`; });
    const end = () => { if (y0 == null) return; y0 = null; sh.style.transition = 'transform .25s'; if (dy > 90) { sh.style.transform = 'translateY(110%)'; setTimeout(closeSheet, 220); } else sh.style.transform = ''; };
    gz.addEventListener('pointerup', end); gz.addEventListener('pointercancel', end); }
  const dt = $('#dashTop'), hm = $('#home');
  if (dt) { let y0 = null; dt.addEventListener('pointerdown', e => { y0 = e.clientY; dt.setPointerCapture(e.pointerId); });
    dt.addEventListener('pointerup', e => { if (y0 == null) return; const d = e.clientY - y0; y0 = null; if (d > 40 || Math.abs(d) < 6) A.full(); }); }
  if (hm) hm.addEventListener('wheel', e => { if (hm.scrollTop <= 0 && e.deltaY < -30 && !S.mapFull && !e.target.closest('.map-slot')) A.full(); }, { passive: true });
  const cg = $('#cg'); if (cg) cg.addEventListener('input', () => { S.create.name = cg.value; });
  const cb = $('#chatBox'); if (cb && S.push && S.push.type === 'chat') cb.scrollTop = cb.scrollHeight;
}
S.chatExtra = {};
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.slotDay != null) S.create.slots[+t.dataset.slotDay].day = t.value;
  if (t.dataset.slotTime != null) S.create.slots[+t.dataset.slotTime].time = t.value;
});
document.addEventListener('click', e => {
  const sb = e.target.closest('.seg[data-anim] button[data-act]');
  if (sb && !sb.classList.contains('on') && !sb.disabled) { e.preventDefault(); const seg = sb.parentNode; seg.style.setProperty('--i', [...seg.children].indexOf(sb)); seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === sb)); const f = A[sb.dataset.act]; setTimeout(() => f && f(sb.dataset.v, sb), 230); return; }
  if (S.info && !e.target.closest('.info')) { S.info = null; const t = $('.tip-float'); if (t) t.remove(); }
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  const f = A[b.dataset.act]; if (f) { e.preventDefault(); f(b.dataset.v, b); }
});
document.addEventListener('submit', e => {
  const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault();
  const inp = f.querySelector('input'); const t = inp.value.trim(); if (!t) return;
  if (f.dataset.form === 'gchat') (S.chatExtra[f.dataset.v] = S.chatExtra[f.dataset.v] || []).push(['me', t]);
  f.insertAdjacentHTML('beforebegin', msg('me', t)); inp.value = '';
  const cb = $('#chatBox'); if (cb && S.push.type === 'chat') cb.scrollTop = cb.scrollHeight;
});
document.addEventListener('keydown', e => {
  const sl = $('#slides'); if (!sl) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const n = Math.max(0, Math.min(2, S.slide + (e.key === 'ArrowLeft' ? 1 : -1))); sl.children[n].scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); }
});
// auto-advance boarding slides
setInterval(() => { const sl = $('#slides'); if (!sl || S.screen !== 'boarding') return; const n = (S.slide + 1) % 3; sl.children[n].scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); }, 5200);

render(); bootMap();
setInterval(() => { const n = document.getElementById('northIc'); if (n && MAP) n.style.transform = `rotate(${-MAP.state.bear}rad)`; }, 120);
}
