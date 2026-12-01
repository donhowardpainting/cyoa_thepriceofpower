// Deterministic world generation: continent, provinces, terrain, rivers.
(function (G) {
  const W = 1600, H = 1000, CELL = 5, GW = W / CELL, GH = H / CELL;

  function generateWorld(seed, nProv = 34) {
    const rng = new G.RNG(seed);
    const N1 = G.makeNoise(seed + 11), N2 = G.makeNoise(seed + 23), N3 = G.makeNoise(seed + 37);
    const n = GW * GH;
    const height = new Float32Array(n), moist = new Float32Array(n);
    const ox = rng.range(0, 100), oy = rng.range(0, 100);
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      const nx = x / GW - 0.5, ny = y / GH - 0.5;
      const d = Math.sqrt((nx * 1.15) ** 2 + (ny * 1.35) ** 2) * 2;
      let h = N1.fbm(x * 0.022 + ox, y * 0.022 + oy, 6);
      h = h * 1.25 - d * d * 0.85 - d * 0.15;
      height[i] = h;
      moist[i] = N2.fbm(x * 0.03 + 50, y * 0.03 + 50, 4);
    }
    // threshold for ~52% land
    const sorted = Array.from(height).sort((a, b) => a - b);
    const thr = sorted[Math.floor(n * 0.5)];
    const land = new Uint8Array(n);
    for (let i = 0; i < n; i++) land[i] = height[i] > thr ? 1 : 0;
    for (let x = 0; x < GW; x++) { land[x] = 0; land[(GH - 1) * GW + x] = 0; }
    for (let y = 0; y < GH; y++) { land[y * GW] = 0; land[y * GW + GW - 1] = 0; }
    // normalise land height to 0..1
    let hmax = -1e9; for (let i = 0; i < n; i++) if (land[i]) hmax = Math.max(hmax, height[i]);
    for (let i = 0; i < n; i++) height[i] = land[i] ? (height[i] - thr) / (hmax - thr) : (height[i] - thr);

    // keep largest component
    const comp = new Int32Array(n).fill(-1);
    let best = -1, bestSize = 0, cid = 0;
    const stack = [];
    for (let i = 0; i < n; i++) {
      if (!land[i] || comp[i] >= 0) continue;
      let size = 0; stack.push(i); comp[i] = cid;
      while (stack.length) {
        const c = stack.pop(); size++;
        const x = c % GW, y = (c / GW) | 0;
        const nb = [x > 0 ? c - 1 : -1, x < GW - 1 ? c + 1 : -1, y > 0 ? c - GW : -1, y < GH - 1 ? c + GW : -1];
        for (const k of nb) if (k >= 0 && land[k] && comp[k] < 0) { comp[k] = cid; stack.push(k); }
      }
      if (size > bestSize) { bestSize = size; best = cid; }
      cid++;
    }
    for (let i = 0; i < n; i++) if (land[i] && comp[i] !== best) land[i] = 0;
    const landCells = []; for (let i = 0; i < n; i++) if (land[i]) landCells.push(i);

    // seed sites with min-distance sampling
    const minD = Math.sqrt(landCells.length / nProv) * 0.85;
    let sites = [];
    let tries = 0;
    while (sites.length < nProv && tries < 20000) {
      tries++;
      const c = landCells[rng.int(0, landCells.length - 1)];
      const x = c % GW, y = (c / GW) | 0;
      const md = tries > 15000 ? minD * 0.6 : minD;
      if (sites.every(s => (s.x - x) ** 2 + (s.y - y) ** 2 > md * md)) sites.push({ x, y });
    }
    const prov = new Int16Array(n).fill(-1);
    const assign = () => {
      for (const c of landCells) {
        const x = c % GW, y = (c / GW) | 0;
        const jitter = (N3.fbm(x * 0.08, y * 0.08, 3) - 0.5) * minD * 0.9;
        let bd = 1e9, bi = 0;
        for (let s = 0; s < sites.length; s++) {
          const d = Math.sqrt((sites[s].x - x) ** 2 + (sites[s].y - y) ** 2) + jitter * (s % 2 ? 1 : -1);
          if (d < bd) { bd = d; bi = s; }
        }
        prov[c] = bi;
      }
    };
    // Lloyd relaxation
    for (let it = 0; it < 3; it++) {
      assign();
      const sx = new Float64Array(sites.length), sy = new Float64Array(sites.length), sc = new Float64Array(sites.length);
      for (const c of landCells) { const p = prov[c]; sx[p] += c % GW; sy[p] += (c / GW) | 0; sc[p]++; }
      sites = sites.map((s, i) => sc[i] ? { x: sx[i] / sc[i], y: sy[i] / sc[i] } : s);
    }
    assign();
    // keep each province's largest fragment; reassign orphans
    for (let pass = 0; pass < 3; pass++) {
      const seen = new Uint8Array(n);
      const keep = new Uint8Array(n);
      const bestFrag = {};
      for (const c of landCells) {
        if (seen[c]) continue;
        const p = prov[c]; const frag = []; stack.push(c); seen[c] = 1;
        while (stack.length) {
          const k = stack.pop(); frag.push(k);
          const x = k % GW, y = (k / GW) | 0;
          for (const m of [x > 0 ? k - 1 : -1, x < GW - 1 ? k + 1 : -1, y > 0 ? k - GW : -1, y < GH - 1 ? k + GW : -1])
            if (m >= 0 && !seen[m] && prov[m] === p) { seen[m] = 1; stack.push(m); }
        }
        if (!bestFrag[p] || bestFrag[p].length < frag.length) bestFrag[p] = frag;
      }
      for (const p in bestFrag) for (const k of bestFrag[p]) keep[k] = 1;
      let changed = 0;
      for (const c of landCells) {
        if (keep[c]) continue;
        const x = c % GW, y = (c / GW) | 0;
        for (const m of [c - 1, c + 1, c - GW, c + GW]) if (land[m] && keep[m] && prov[m] !== prov[c]) { prov[c] = prov[m]; changed++; break; }
      }
      if (!changed) break;
    }

    // build province records
    const P = sites.map((s, i) => ({ id: i, cells: 0, sx: 0, sy: 0, h: 0, m: 0, coast: 0, nb: {} }));
    for (const c of landCells) {
      const p = P[prov[c]]; const x = c % GW, y = (c / GW) | 0;
      p.cells++; p.sx += x; p.sy += y; p.h += height[c]; p.m += moist[c];
      for (const m of [c - 1, c + 1, c - GW, c + GW]) {
        if (!land[m]) p.coast++;
        else if (prov[m] !== prov[c]) p.nb[prov[m]] = (p.nb[prov[m]] || 0) + 1;
      }
    }
    const usedNames = new Set();
    const provinces = P.filter(p => p.cells > 0).map(p => {
      const mx = p.sx / p.cells, my = p.sy / p.cells;
      // nearest own cell to centroid
      let bd = 1e9, bc = 0;
      for (const c of landCells) if (prov[c] === p.id) { const d = (c % GW - mx) ** 2 + (((c / GW) | 0) - my) ** 2; if (d < bd) { bd = d; bc = c; } }
      const h = p.h / p.cells, m = p.m / p.cells;
      let terrain = 'plains';
      if (h > 0.62) terrain = 'mountains';
      else if (h > 0.45) terrain = 'hills';
      else if (m > 0.58 && h < 0.2) terrain = 'marsh';
      else if (m > 0.52) terrain = 'forest';
      else if (p.coast > 14 && h < 0.25) terrain = 'coast';
      let name;
      do { name = rng.pick(G.D.PROVINCE_PREFIX) + rng.pick(G.D.PROVINCE_SUFFIX); } while (usedNames.has(name));
      usedNames.add(name);
      return {
        id: p.id, name, terrain, area: p.cells, coastal: p.coast > 3,
        cx: (bc % GW + 0.5) * CELL, cy: (((bc / GW) | 0) + 0.5) * CELL,
        neighbors: Object.keys(p.nb).filter(k => p.nb[k] >= 2).map(Number),
      };
    });
    // reindex ids if any empty
    const idMap = {}; provinces.forEach((p, i) => { idMap[p.id] = i; });
    provinces.forEach(p => { p.id = idMap[p.id]; p.neighbors = p.neighbors.filter(k => idMap[k] != null).map(k => idMap[k]); });
    for (const c of landCells) prov[c] = idMap[prov[c]];

    // sea distance field (for coast ripples)
    const seaDist = new Uint8Array(n).fill(255);
    let q = [];
    for (let i = 0; i < n; i++) if (land[i]) { seaDist[i] = 0; q.push(i); }
    while (q.length) {
      const nq = [];
      for (const c of q) {
        const x = c % GW, y = (c / GW) | 0, d = seaDist[c] + 1;
        if (d > 40) continue;
        for (const m of [x > 0 ? c - 1 : -1, x < GW - 1 ? c + 1 : -1, y > 0 ? c - GW : -1, y < GH - 1 ? c + GW : -1])
          if (m >= 0 && seaDist[m] > d) { seaDist[m] = d; nq.push(m); }
      }
      q = nq;
    }

    // rivers
    const rivers = [];
    const highCells = landCells.filter(c => height[c] > 0.5);
    rng.shuffle(highCells);
    const riverMask = new Uint8Array(n);
    for (let rI = 0; rI < Math.min(6, highCells.length); rI++) {
      let c = highCells[rI];
      const path = []; const visited = new Set(); let joined = false;
      for (let step = 0; step < 400; step++) {
        visited.add(c);
        const x = c % GW, y = (c / GW) | 0;
        path.push([(x + 0.5) * CELL, (y + 0.5) * CELL]);
        if (!land[c]) break;
        if (riverMask[c] && step > 3) { joined = true; break; }
        riverMask[c] = 1;
        let bn = -1, bh = 1e9;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const m = c + dy * GW + dx;
          if (m < 0 || m >= n || visited.has(m)) continue;
          const hh = height[m] + rng.range(0, 0.02);
          if (hh < bh) { bh = hh; bn = m; }
        }
        if (bn < 0) break;
        c = bn;
      }
      if (path.length > 12 && (!land[c] || joined)) rivers.push(path);
    }

    return { W, H, CELL, GW, GH, land, prov, height, moist, seaDist, provinces, rivers };
  }

  G.generateWorld = generateWorld;
})(window);
