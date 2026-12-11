/* Steps — ceramic 3D map of Tel Aviv.
   Same city model as SHEKET (tlvTiles.json buildings/roads/parks, tlvGraph.json walking graph),
   re-skinned as glazed white porcelain. Exposes window.TLVMap. */
(function () {
  'use strict';
  const O = { lat: 32.078, lng: 34.778 }, KX = 2360, KZ = 2775, M = 1 / 40, HX = 1.7;
  const proj = (lat, lng) => ({ x: (lng - O.lng) * KX, z: -(lat - O.lat) * KZ });
  const unproj = (x, z) => ({ lat: O.lat - z / KZ, lng: O.lng + x / KX });
  const tLng = (x, zz) => x / 2 ** zz * 360 - 180;
  const tLat = (y, zz) => { const n = Math.PI - 2 * Math.PI * y / 2 ** zz; return 180 / Math.PI * Math.atan(Math.sinh(n)); };

  const PAL = {
    bg: 0xeef1ef, ground: 0xe5eae7, road: 0xf5f7f6, major: 0xf9fbfa, path: 0xeef2f0,
    park: 0xb9dd9c, parkEdge: 0xcddbc4, water: 0x8dcfe0, sand: 0xf2deb0,
    bld: [0xfffefb, 0xf8ede2, 0xeaf1f7, 0xe9f3ec, 0xf6ebef, 0xf2efe6, 0xfbf6ea, 0xeeeef6]
  };
  const ROADW = { motorway: .55, trunk: .5, primary: .46, secondary: .4, tertiary: .34, minor: .24, service: .16, pedestrian: .2, path: .09, track: .09 };

  let DATA = null;
  function load(base, onProgress) {
    if (DATA) return Promise.resolve(DATA);
    const files = ['tlvTiles.json', 'tlvGraph.json'];
    const got = [0, 0], tot = [3950646, 2366071];
    return Promise.all(files.map((f, i) => fetch(base + f).then(async r => {
      const rd = r.body.getReader(), chunks = [];
      for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got[i] += value.length; onProgress && onProgress((got[0] + got[1]) / (tot[0] + tot[1])); }
      const blob = new Blob(chunks); return JSON.parse(await blob.text());
    }))).then(([tiles, graph]) => (DATA = { tiles, graph }));
  }

  /* ---------- geometry builders ---------- */
  function ringArea(r) { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a; }

  function buildTile(key, tile, zz) {
    const [tx, ty] = key.split('/').map(Number);
    const g = new THREE.Group();
    const ext = (tile.building || tile.transportation || {}).extent || 4096;
    const toV = (px, py) => { const p = proj(tLat(ty + py / ext, zz), tLng(tx + px / ext, zz)); return new THREE.Vector2(p.x, p.z); };

    // buildings: extruded with a soft chamfered top (glaze edge)
    const pos = [], nor = [], col = [];
    const c = new THREE.Color();
    const pushTri = (a, b, cc, na, nb, nc, color) => {
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z, cc.x, cc.y, cc.z);
      nor.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nc.x, nc.y, nc.z);
      for (let k = 0; k < 3; k++) col.push(color.r, color.g, color.b);
    };
    let bi = 0;
    const addBuilding = (outer, holes, h) => {
      const pts = outer.map(p => toV(p[0], p[1]));
      if (pts.length < 3) return;
      if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse();
      const hp = holes.map(r => { const a = r.map(p => toV(p[0], p[1])); if (!THREE.ShapeUtils.isClockWise(a)) a.reverse(); return a; });
      const tint = PAL.bld[bi++ % PAL.bld.length];
      // subtle ambient-occlusion-ish darkening for low buildings
      c.setHex(tint); const shade = 0.975 + Math.min(1, h / 3) * 0.025; c.multiplyScalar(shade);
      const bev = Math.min(0.06, h * 0.25);
      const loops = [pts, ...hp];
      for (const L of loops) {
        const n = L.length;
        for (let i = 0; i < n; i++) {
          const p = L[i], q = L[(i + 1) % n];
          const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy) || 1;
          const nx = dy / len, ny = -dx / len; // outward for CCW in x,z (z flipped) — corrected by sign test below
          const N = new THREE.Vector3(nx, 0, ny);
          const fc = c.clone(); const ang = Math.atan2(ny, nx); fc.offsetHSL(.012 * Math.sin(ang * 2), .02 * Math.cos(ang), -.012 * (1 + Math.sin(ang)));
          const a0 = new THREE.Vector3(p.x, 0, p.y), b0 = new THREE.Vector3(q.x, 0, q.y);
          const a1 = new THREE.Vector3(p.x, h - bev, p.y), b1 = new THREE.Vector3(q.x, h - bev, q.y);
          pushTri(a0, b0, b1, N, N, N, fc); pushTri(a0, b1, a1, N, N, N, fc);
          // chamfer band
          const ia = new THREE.Vector3(p.x - nx * bev, h, p.y - ny * bev), ib = new THREE.Vector3(q.x - nx * bev, h, q.y - ny * bev);
          const Nc = new THREE.Vector3(nx * .7, .7, ny * .7);
          pushTri(a1, b1, ib, Nc, Nc, Nc, c); pushTri(a1, ib, ia, Nc, Nc, Nc, c);
        }
      }
      // roof
      const tris = THREE.ShapeUtils.triangulateShape(pts, hp);
      const all = [].concat(pts, ...hp);
      const up = new THREE.Vector3(0, 1, 0);
      const cr = c.clone().multiplyScalar(1.012);
      for (const t of tris) {
        const v = t.map(i => new THREE.Vector3(all[i].x, h, all[i].y));
        pushTri(v[0], v[2], v[1], up, up, up, cr);
      }
    };
    if (tile.building) for (const f of tile.building.features) {
      if (f.type !== 3 || (f.props && f.props.hide_3d)) continue;
      const h = Math.max(5, (f.props && f.props.render_height) || 8) * M * HX;
      let outer = null, holes = [];
      for (const r of f.rings) {
        if (ringArea(r) > 0) { if (outer) addBuilding(outer, holes, h); outer = r; holes = []; }
        else if (outer) holes.push(r);
      }
      if (outer) addBuilding(outer, holes, h);
    }
    if (pos.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      fixWinding(geo);
      const m = new THREE.Mesh(geo, MAT.bld); m.castShadow = true; m.receiveShadow = true; g.add(m);
    }

    // parks & water as flat glazed inlays
    const flat = (layer, mat, y) => {
      if (!tile[layer]) return;
      const shapes = [];
      if (layer === 'park') for (const f of tile[layer].features) { const r = f.rings[0]; if (!r || r.length < 3) continue; const v = r.map(p => toV(p[0], p[1])); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; v.forEach(q => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.y); z1 = Math.max(z1, q.y); }); const n = Math.min(400, Math.round((x1 - x0) * (z1 - z0) * 1.6)); for (let i = 0; i < n; i++) { const x = x0 + Math.random() * (x1 - x0), z = z0 + Math.random() * (z1 - z0); if (inPoly(x, z, v)) TREES.push(x, z); } }
      for (const f of tile[layer].features) {
        if (f.type !== 3) continue;
        let sh = null;
        for (const r of f.rings) {
          const v = r.map(p => toV(p[0], p[1]));
          if (ringArea(r) > 0) { sh = new THREE.Shape(v); shapes.push(sh); }
          else if (sh) sh.holes.push(new THREE.Path(v));
        }
      }
      if (!shapes.length) return;
      const geo = faceUp(new THREE.ShapeGeometry(shapes).rotateX(Math.PI / 2));
      const m = new THREE.Mesh(geo, mat); m.position.y = y; m.receiveShadow = true; g.add(m);
    };
    flat('park', MAT.park, 0.015); flat('water', MAT.water, 0.01);

    // roads as ribbons
    if (tile.transportation) {
      const rp = [], rc = [];
      for (const f of tile.transportation.features) {
        const cls = (f.props && f.props.class) || 'minor';
        if (f.props && f.props.brunnel === 'tunnel') continue;
        const w = ROADW[cls] || .2;
        const colr = new THREE.Color(cls === 'path' || cls === 'track' ? PAL.path : (w > .38 ? PAL.major : PAL.road));
        const y = w > .38 ? 0.03 : 0.025;
        for (const line of f.rings) {
          const v = line.map(p => toV(p[0], p[1]));
          for (let i = 0; i < v.length - 1; i++) {
            const a = v[i], b = v[i + 1]; const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
            const nx = -dy / l * w / 2, ny = dx / l * w / 2;
            const ex = dx / l * w * .45, ey = dy / l * w * .45; // overlap caps
            const P = [[a.x - ex + nx, a.y - ey + ny], [a.x - ex - nx, a.y - ey - ny], [b.x + ex - nx, b.y + ey - ny], [b.x + ex + nx, b.y + ey + ny]];
            const idx = [0, 1, 2, 0, 2, 3];
            for (const k of idx) { rp.push(P[k][0], y, P[k][1]); rc.push(colr.r, colr.g, colr.b); }
          }
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3));
      upTris(geo); geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(rp.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
      const m = new THREE.Mesh(geo, MAT.road); m.receiveShadow = true; g.add(m);
    }
    return g;
  }
  // make every triangle face its stored normal (so DoubleSide isn't needed for lighting)
  function fixWinding(geo) {
    const p = geo.attributes.position.array, n = geo.attributes.normal.array;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();
    for (let i = 0; i < p.length; i += 9) {
      A.set(p[i], p[i + 1], p[i + 2]); B.set(p[i + 3], p[i + 4], p[i + 5]); C.set(p[i + 6], p[i + 7], p[i + 8]);
      B.sub(A); C.sub(A); B.cross(C);
      N.set(n[i] + n[i + 3] + n[i + 6], n[i + 1] + n[i + 4] + n[i + 7], n[i + 2] + n[i + 5] + n[i + 8]);
      if (B.dot(N) < 0) {
        for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; const u = n[i + 3 + k]; n[i + 3 + k] = n[i + 6 + k]; n[i + 6 + k] = u; }
      }
    }
    // outward normals for walls: flip wall normals that point inside the building (sign unknown from ring order)
  }

  function faceUp(geo) {
    if (geo.index) { const ix = geo.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } }
    const n = geo.attributes.normal; if (n) for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    return geo;
  }
  function upTris(geo) { // non-indexed: make every triangle CCW seen from +y
    const p = geo.attributes.position.array;
    for (let i = 0; i < p.length; i += 9) {
      const ax = p[i], az = p[i + 2], bx = p[i + 3], bz = p[i + 5], cx = p[i + 6], cz = p[i + 8];
      if ((bx - ax) * (cz - az) - (bz - az) * (cx - ax) > 0) for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; }
    }
    return geo;
  }
  const TREES = [];
  function inPoly(x, z, v) { let c = false; for (let i = 0, j = v.length - 1; i < v.length; j = i++) { if (((v[i].y > z) !== (v[j].y > z)) && (x < (v[j].x - v[i].x) * (z - v[i].y) / (v[j].y - v[i].y) + v[i].x)) c = !c; } return c; }
  function streetTrees() {
    const { nodes, edges, names } = DATA.graph; const out = [];
    const re = /שדרות|שד'|טיילת|ירקון|גן /;
    let k = 0;
    for (const [a, b, len, nm, busy] of edges) {
      const blvd = re.test(names[nm] || '');
      if (!blvd && (busy || (k++ % 3) !== 0)) continue;
      const A = proj(nodes[a][0], nodes[a][1]), B = proj(nodes[b][0], nodes[b][1]);
      const dx = B.x - A.x, dz = B.z - A.z, L = Math.hypot(dx, dz); if (L < .05) continue;
      const nx = -dz / L, nz = dx / L, n = Math.max(1, Math.round(L / (blvd ? .5 : .9)));
      for (let i = 0; i < n; i++) { const t = (i + .5) / n; for (const sd of (blvd ? [-1, 1] : [(i % 2) * 2 - 1])) out.push(A.x + dx * t + nx * .3 * sd, A.z + dz * t + nz * .3 * sd); }
    }
    return out;
  }
  let MAT = null;
  function makeMats() {
    if (MAT) return MAT;
    MAT = {
      bld: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: 0, side: THREE.DoubleSide }),
      road: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, metalness: 0 }),
      park: new THREE.MeshStandardMaterial({ color: PAL.park, roughness: .85 }),
      water: new THREE.MeshStandardMaterial({ color: PAL.water, roughness: .3 }),
      ground: new THREE.MeshStandardMaterial({ color: PAL.ground, roughness: 1 })
    };
    return MAT;
  }

  /* ---------- walking graph & quiet routing ---------- */
  let G = null;
  function graph() {
    if (G) return G;
    const { nodes, edges, names } = DATA.graph;
    const adj = Array.from({ length: nodes.length }, () => []);
    edges.forEach(([a, b, len, nm, busy]) => { adj[a].push([b, len, nm, busy]); adj[b].push([a, len, nm, busy]); });
    // greenness bonus near known shaded boulevards / parks
    const GREEN = /שדרות|שד'|גן |פארק|טיילת|רוטשילד|נורדאו|בן גוריון|ח"ן|חן|ירקון/;
    const green = names.map(n => GREEN.test(n));
    // keep only the main connected network for snapping
    const comp = new Int32Array(nodes.length).fill(-1), sizes = [];
    for (let i = 0, c = 0; i < nodes.length; i++) { if (comp[i] >= 0) continue; const stck = [i]; comp[i] = c; let n = 0; while (stck.length) { const u = stck.pop(); n++; for (const [v] of adj[u]) if (comp[v] < 0) { comp[v] = c; stck.push(v); } } sizes.push(n); c++; }
    const main = sizes.indexOf(Math.max(...sizes));
    G = { nodes, adj, names, green, ok: i => comp[i] === main };
    return G;
  }
  function nearest(lat, lng) {
    const { nodes, adj, ok } = graph(); let best = 0, bd = 1e9;
    for (let i = 0; i < nodes.length; i++) { if (!ok(i)) continue; const d = (nodes[i][0] - lat) ** 2 + ((nodes[i][1] - lng) * .85) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  }
  function route(a, b, quiet = true) {
    const { nodes, adj, green } = graph();
    const s = nearest(a[0], a[1]), t = nearest(b[0], b[1]);
    const dist = new Float64Array(nodes.length).fill(Infinity), prev = new Int32Array(nodes.length).fill(-1), meters = new Float64Array(nodes.length);
    const heap = [[0, s]]; dist[s] = 0;
    const push = (x) => { heap.push(x); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [d, u] = pop(); if (u === t) break; if (d > dist[u]) continue;
      for (const [v, len, nm, busy] of adj[u]) {
        let w = len; if (quiet) { if (busy) w *= 2.6; if (green[nm]) w *= .55; }
        if (d + w < dist[v]) { dist[v] = d + w; prev[v] = u; meters[v] = meters[u] + len; push([dist[v], v]); }
      }
    }
    const path = []; for (let u = t; u !== -1; u = prev[u]) path.push(nodes[u]);
    path.reverse();
    return { coords: path, meters: meters[t] };
  }
  function loop(points, quiet = true) {
    let coords = [], meters = 0;
    for (let i = 0; i < points.length - 1; i++) { const r = route(points[i], points[i + 1], quiet); coords = coords.concat(i ? r.coords.slice(1) : r.coords); meters += r.meters; }
    return { coords, meters };
  }

  /* ---------- the map view ---------- */
  function create(el, opts = {}) {
    makeMats();
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: !!opts.preserve });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.NoToneMapping;
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    const overlay = document.createElement('div'); overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden'; el.appendChild(overlay);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(PAL.bg); scene.fog = new THREE.Fog(PAL.bg, 60, 220);
    const cam = new THREE.PerspectiveCamera(30, 1, 3, 1600);
    scene.add(new THREE.HemisphereLight(0xfffcf7, 0xa9b9dc, .6));
    const sun = new THREE.DirectionalLight(0xfff3e4, .36);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 120 });
    sun.shadow.radius = 6; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    scene.add(sun, sun.target);
    const amb = new THREE.AmbientLight(0xfff4ea, .1); scene.add(amb);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), MAT.ground);
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    // the sea west of the coastline (approximate coastline polyline)
    const coast = [[32.13, 34.787], [32.118, 34.7835], [32.105, 34.7745], [32.094, 34.7695], [32.085, 34.7665], [32.075, 34.7635], [32.066, 34.7605], [32.058, 34.7575], [32.05, 34.7525], [32.044, 34.7495], [32.035, 34.744], [32.02, 34.738]];
    const seaShape = new THREE.Shape([...coast.map(([la, ln]) => { const p = proj(la, ln); return new THREE.Vector2(p.x, p.z); }), ...[[32.02, 34.6], [32.13, 34.6]].map(([la, ln]) => { const p = proj(la, ln); return new THREE.Vector2(p.x, p.z); })]);
    const sea = new THREE.Mesh(faceUp(new THREE.ShapeGeometry(seaShape).rotateX(Math.PI / 2)), MAT.water);
    const sandPts = [...coast.map(([la, ln]) => proj(la, ln)), ...coast.slice().reverse().map(([la, ln]) => proj(la, ln + .0016))].map(p => new THREE.Vector2(p.x, p.z));
    const sand = new THREE.Mesh(faceUp(new THREE.ShapeGeometry(new THREE.Shape(sandPts)).rotateX(Math.PI / 2)), new THREE.MeshStandardMaterial({ color: PAL.sand, roughness: 1 }));
    sand.position.y = 0.002; sand.receiveShadow = true; scene.add(sand); sea.position.y = 0.003; sea.receiveShadow = true; scene.add(sea);

    const PARKS = [
      [[32.0985, 34.7880], [32.1010, 34.7960], [32.1035, 34.8060], [32.1040, 34.8140], [32.0995, 34.8140], [32.0975, 34.8040], [32.0955, 34.7930]],
      [[32.0918, 34.7700], [32.0935, 34.7722], [32.0905, 34.7745], [32.0888, 34.7718]],
      [[32.0612, 34.7555], [32.0640, 34.7590], [32.0600, 34.7612], [32.0575, 34.7580]],
      [[32.0742, 34.7728], [32.0748, 34.7745], [32.0730, 34.7752], [32.0724, 34.7735]],
      [[32.0868, 34.8030], [32.0890, 34.8070], [32.0865, 34.8095], [32.0845, 34.8055]]
    ];
    for (const poly of PARKS) {
      const v = poly.map(([la, ln]) => { const p = proj(la, ln); return new THREE.Vector2(p.x, p.z); });
      const pm = new THREE.Mesh(faceUp(new THREE.ShapeGeometry(new THREE.Shape(v)).rotateX(Math.PI / 2)), MAT.park); pm.position.y = .012; pm.receiveShadow = true; scene.add(pm);
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; v.forEach(q => { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.y); z1 = Math.max(z1, q.y); });
      const n = Math.min(900, Math.round((x1 - x0) * (z1 - z0) * 2.2));
      for (let i = 0; i < n; i++) { const x = x0 + Math.random() * (x1 - x0), z = z0 + Math.random() * (z1 - z0); if (inPoly(x, z, v)) TREES.push(x, z); }
    }
    const city = new THREE.Group(); scene.add(city);
    const tiles = DATA.tiles;
    for (const k of Object.keys(tiles.tiles)) city.add(buildTile(k, tiles.tiles[k], tiles.z));
    const fx = new THREE.Group(); scene.add(fx); let flows = [];
    // trees: boulevards + parks, soft glazed green
    { const pts = streetTrees().concat(TREES); const n = pts.length / 2;
      const geo = new THREE.IcosahedronGeometry(.17, 0); geo.translate(0, .24, 0);
      const tm = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: .7, flatShading: true }), n);
      const m4 = new THREE.Matrix4(), c = new THREE.Color(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
      const greens = [0x7cbf63, 0x8fcb70, 0x6aae55, 0x9ad27a];
      for (let i = 0; i < n; i++) { const k = .75 + Math.random() * .55; sc.set(k, k * (.9 + Math.random() * .3), k); ps.set(pts[i * 2], 0, pts[i * 2 + 1]); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6); m4.compose(ps, q, sc); tm.setMatrixAt(i, m4); tm.setColorAt(i, c.setHex(greens[i % 4])); }
      tm.castShadow = true; tm.receiveShadow = true; scene.add(tm); }

    // camera state (orbit around target)
    const st = { tx: 0, tz: 0, dist: 60, tilt: .9, bear: 0 };
    const goal = { ...st }; let flying = false;
    function applyCam() {
      const sx = Math.sin(st.bear), cx = Math.cos(st.bear);
      cam.position.set(st.tx + sx * Math.sin(st.tilt) * st.dist, Math.cos(st.tilt) * st.dist, st.tz + cx * Math.sin(st.tilt) * st.dist);
      cam.lookAt(st.tx, 0, st.tz);
      sun.target.position.set(st.tx, 0, st.tz); sun.position.set(st.tx - 14, 30, st.tz + 12);
      const s = Math.min(70, Math.max(16, st.dist * .42)); Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s }); sun.shadow.camera.updateProjectionMatrix();
      scene.fog.near = st.dist * 2.2; scene.fog.far = st.dist * 6;
    }
    function view(v, instant) { if (v.keepInset !== true && inset) { inset = 0; resize(); } Object.assign(goal, v); if (v.lat != null) { const p = proj(v.lat, v.lng); goal.tx = p.x; goal.tz = p.z; } if (instant) Object.assign(st, goal); flying = true; }

    // input
    const ptrs = new Map(); let last = null;
    const cv = renderer.domElement;
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => { opts.onStart && opts.onStart(); cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); flying = false; last = snapshot(); });
    const snapshot = () => { const a = [...ptrs.values()]; if (a.length >= 2) { const dx = a[1].x - a[0].x, dy = a[1].y - a[0].y; return { n: 2, cx: (a[0].x + a[1].x) / 2, cy: (a[0].y + a[1].y) / 2, d: Math.hypot(dx, dy), ang: Math.atan2(dy, dx) }; } return a.length ? { n: 1, cx: a[0].x, cy: a[0].y } : null; };
    cv.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const s = snapshot(); if (!s || !last || s.n !== last.n) { last = s; return; }
      const k = st.dist / el.clientHeight * .75;
      const dx = s.cx - last.cx, dy = s.cy - last.cy;
      if (s.n === 1 && !e.shiftKey && !e.ctrlKey && !(e.buttons & 2)) {
        const sx = Math.sin(st.bear), cx = Math.cos(st.bear);
        st.tx -= (dx * cx + dy * sx / Math.cos(st.tilt * .6)) * k; st.tz -= (-dx * sx + dy * cx / Math.cos(st.tilt * .6)) * k;
      } else if (s.n === 1) { st.bear -= dx * .006; st.tilt = Math.min(1.3, Math.max(.15, st.tilt - dy * .004)); }
      else { st.dist = Math.min(400, Math.max(14, st.dist * last.d / s.d)); st.bear -= (s.ang - last.ang); st.tilt = Math.min(1.3, Math.max(.15, st.tilt - dy * .004)); }
      last = s; Object.assign(goal, st); opts.onMove && opts.onMove();
    });
    const up = e => { ptrs.delete(e.pointerId); last = snapshot(); };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); st.dist = Math.min(400, Math.max(14, st.dist * (1 + e.deltaY * .0012))); Object.assign(goal, st); }, { passive: false });

    // routes: glazed ribbon with a soft halo
    function setRoutes(list) {
      fx.children.slice().forEach(c => { fx.remove(c); c.geometry.dispose(); c.material.dispose(); }); flows = [];
      const K = Math.max(1, goal.dist / 120);
      for (const r of list || []) {
        if (!r.coords || r.coords.length < 2) continue;
        const pts = r.coords.map(([la, ln]) => proj(la, ln));
        let ro = 5;
        const ribbon = (w, color, y, op) => {
          const p = [];
          for (let i = 0; i < pts.length - 1; i++) {
            const a = pts[i], b = pts[i + 1]; const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz); if (l < 1e-6) continue;
            const nx = -dz / l * w / 2, nz = dx / l * w / 2, ex = 0, ez = 0;
            const P = [[a.x - ex + nx, a.z - ez + nz], [a.x - ex - nx, a.z - ez - nz], [b.x + ex - nx, b.z + ez - nz], [b.x + ex + nx, b.z + ez + nz]];
            for (const k of [0, 1, 2, 0, 2, 3]) p.push(P[k][0], y, P[k][1]);
          }
          const seg = 10;
          for (const q of pts) for (let k = 0; k < seg; k++) { const a1 = k / seg * Math.PI * 2, a2 = (k + 1) / seg * Math.PI * 2; p.push(q.x, y, q.z, q.x + Math.cos(a1) * w / 2, y, q.z + Math.sin(a1) * w / 2, q.x + Math.cos(a2) * w / 2, y, q.z + Math.sin(a2) * w / 2); }
          const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); upTris(geo);
          const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, depthTest: goal.dist < 60, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
          m.renderOrder = ro++; fx.add(m);
        };
        const w = (r.width || .32) * (r.fixed ? 1 : K);
        const yy = .06 + .02 * K; const hc = new THREE.Color(r.halo || r.color).lerp(new THREE.Color(0xffffff), .72).getHex(); ribbon(w * 2.6, hc, yy, 1); ribbon(w * 1.55, 0xffffff, yy + .01 * K, 1); ribbon(w, r.color, yy + .02 * K, 1);
        if (r.live) { // a soft light sweep travelling along live routes
          const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
          const col = new THREE.Color(r.color).lerp(new THREE.Color(0xffffff), .6);
          const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .9, depthWrite: false, depthTest: goal.dist < 60, fog: false }));
          m.renderOrder = 20; fx.add(m);
          flows.push({ pts, cum, L: cum[cum.length - 1], m, w: w * .62, y: yy + .03 * K, t0: performance.now() });
        }
      }
    }

    // html markers pinned to lat/lng
    let markers = [];
    function setMarkers(list) {
      overlay.innerHTML = ''; markers = (list || []).map(m => { const p = proj(m.lat, m.lng); const n = m.el; n.style.position = 'absolute'; n.style.left = '0'; n.style.top = '0'; n.style.pointerEvents = 'auto'; n.style.willChange = 'transform'; overlay.appendChild(n); return { ...m, x: p.x, z: p.z, y: m.y || 0 }; });
    }
    const V = new THREE.Vector3();
    function placeMarkers() {
      const W = el.clientWidth, H = el.clientHeight;
      for (const m of markers) {
        V.set(m.x, m.y, m.z).project(cam);
        const vis = V.z < 1 && Math.abs(V.x) < 1.3 && Math.abs(V.y) < 1.3;
        m.el.style.display = vis ? '' : 'none';
        if (vis) m.el.style.transform = `translate(${(V.x + 1) / 2 * W}px,${(1 - V.y) / 2 * H}px) translate(-50%,-${m.anchor === 'center' ? 50 : 100}%)`;
      }
    }

    let inset = 0;
    function resize() { const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return; renderer.setSize(W, H, false); cam.aspect = W / H; if (inset > 0) cam.setViewOffset(W, H * (1 + inset), 0, H * inset, W, H); else cam.clearViewOffset(); cam.updateProjectionMatrix(); }
    const ro = new ResizeObserver(resize); ro.observe(el); resize();
    let raf = 0, alive = true, idle = 0;
    const tick = () => {
      if (!alive) return; raf = requestAnimationFrame(tick);
      if (flying) {
        let d = 0; for (const k of ['tx', 'tz', 'dist', 'tilt', 'bear']) { st[k] += (goal[k] - st[k]) * .085; d += Math.abs(goal[k] - st[k]); }
        if (d < 1e-3) flying = false;
      } else if (opts.drift) { st.bear += opts.driftSpeed || .0007; goal.bear = st.bear; }
      for (const f of flows) {
        const T = 2.6, ph = ((performance.now() - f.t0) / 1000 % T) / 1.5; // 1.5s sweep, then rest
        if (ph > 1) { f.m.visible = false; continue; }
        f.m.visible = true;
        const len = f.L * .28, head = (f.L + len) * (1 - Math.pow(1 - ph, 2)), d0 = Math.max(0, head - len), d1 = Math.min(f.L, head);
        const at = d => { let j = 1; while (j < f.cum.length - 1 && f.cum[j] < d) j++; const a = f.pts[j - 1], b = f.pts[j], t = (d - f.cum[j - 1]) / ((f.cum[j] - f.cum[j - 1]) || 1); return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, j }; };
        const P0 = at(d0), P1 = at(d1), seq = [P0]; for (let j = P0.j; j < P1.j; j++) seq.push(f.pts[j]); seq.push(P1);
        const arr = [];
        for (let i = 0; i < seq.length - 1; i++) { const a = seq[i], b = seq[i + 1], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz); if (l < 1e-5) continue; const nx = -dz / l * f.w / 2, nz = dx / l * f.w / 2;
          const Q = [[a.x + nx, a.z + nz], [a.x - nx, a.z - nz], [b.x - nx, b.z - nz], [b.x + nx, b.z + nz]]; for (const k of [0, 2, 1, 0, 3, 2]) arr.push(Q[k][0], f.y, Q[k][1]); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); upTris(g); f.m.geometry.dispose(); f.m.geometry = g;
      }
      applyCam(); renderer.render(scene, cam); placeMarkers();
    };
    applyCam(); tick();
    function fit(coords, o = {}) {
      const pts = coords.map(([la, ln]) => proj(la, ln));
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
      const bear = o.bear != null ? o.bear : goal.bear, tilt = o.tilt != null ? o.tilt : .62;
      // extent along screen axes
      const sx = Math.sin(bear), cx = Math.cos(bear);
      let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
      for (const p of pts) { const a = p.x * cx - p.z * sx, b = p.x * sx + p.z * cx; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
      const W = el.clientWidth || 390, H = el.clientHeight || 800, use = 1 - (o.top || 0) - (o.bottom || 0);
      const vf = cam.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * W / H);
      const dw = (a1 - a0) / 2 / Math.tan(hf / 2) * 1.25, dh = (b1 - b0) * Math.cos(tilt * .7) / 2 / Math.tan(vf / 2) / Math.max(.3, use) * 1.2;
      const dist = Math.min(320, Math.max(22, dw, dh));
      let tx = (x0 + x1) / 2, tz = (z0 + z1) / 2;
      if (o.orbit) { inset = Math.max(0, (o.bottom || 0) - (o.top || 0)); resize(); }
      else { const shift = ((o.bottom || 0) - (o.top || 0)) * dist * Math.tan(vf / 2) * 1.1; tx += sx * shift; tz += cx * shift; }
      view({ tx, tz, dist: o.orbit ? Math.min(320, dist * 1.35) : dist, tilt, bear, keepInset: !!o.orbit }, o.instant);
    }
    function moveMarker(el2, lat, lng) { const m = markers.find(q => q.el === el2); if (m) { const p = proj(lat, lng); m.x = p.x; m.z = p.z; } }
    return {
      view, fit, moveMarker, setDrift(v, sp) { opts.drift = v; opts.driftSpeed = sp; }, get state() { return { ...st }; }, mount(parent) { parent.appendChild(el); },
      setRoutes, setMarkers, proj, unproj, renderer, scene, camera: cam,
      pause() { alive = false; cancelAnimationFrame(raf); }, resume() { if (!alive) { alive = true; tick(); } },
      dispose() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); el.innerHTML = ''; }
    };
  }

  window.TLVMap = { load, create, route, loop, proj, unproj, nearest: (a, b) => { const n = graph().nodes[nearest(a, b)]; return n; }, graph: () => graph() };
})();
