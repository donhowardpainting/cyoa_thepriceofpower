// Painted, animated map renderer with camera controls.
(function (G) {
  const S = 1.5; // static layer resolution multiplier
  const smooth = (a, b, x) => { const t = G.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const hexRgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

  class MapView {
    constructor(canvas, world, game, handlers) {
      this.cv = canvas; this.ctx = canvas.getContext('2d');
      this.world = world; this.game = game; this.h = handlers || {};
      this.cam = { s: 1, x: 0, y: 0 }; this.camTarget = null;
      this.selected = null; this.hover = null; this.moveTargets = [];
      this.anims = []; this.effects = []; this.floaters = [];
      this.time = 0; this.dirtyOwners = true;
      this.buildStatic();
      this.buildClouds();
      this.buildProvinceEdges();
      this.setupInput();
      this.resize();
      this._onResize = () => { if (!this.dead) this.resize(); }; window.addEventListener('resize', this._onResize);
      this.fit();
      this._loop = this.loop.bind(this);
      requestAnimationFrame(this._loop);
    }

    // ---------- static painting ----------
    buildStatic() {
      const w = this.world, { GW, GH, CELL } = w;
      const PW = Math.round(w.W * S), PH = Math.round(w.H * S);
      const cv = document.createElement('canvas'); cv.width = PW; cv.height = PH;
      const ctx = cv.getContext('2d');
      const img = ctx.createImageData(PW, PH); const d = img.data;
      // fields
      const n = GW * GH, field = new Float32Array(n), sd = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        field[i] = w.land[i] ? Math.max(w.height[i], 0.002) : Math.min(w.height[i], -0.004);
        if (!w.land[i] && w.height[i] > -0.004) field[i] = -0.03;
        sd[i] = w.seaDist[i] === 255 ? 40 : w.seaDist[i];
      }
      // noise tile
      const T = 512, tile = new Float32Array(T * T), NZ = G.makeNoise(4242);
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) tile[y * T + x] = NZ.fbm(x / 24, y / 24, 4);
      const tget = (x, y) => {
        x = Math.abs(x) % (2 * T); y = Math.abs(y) % (2 * T);
        if (x >= T) x = 2 * T - 1 - x; if (y >= T) y = 2 * T - 1 - y;
        return tile[(y | 0) * T + (x | 0)];
      };
      const parch = [214, 196, 146], lush = [158, 164, 100], forest = [116, 136, 82], hill = [178, 154, 106], mount = [146, 136, 122], snow = [238, 234, 224];
      const shal = [138, 176, 166], deep = [58, 92, 116];
      for (let py = 0; py < PH; py++) {
        const gy = py / S / CELL - 0.5;
        const y0 = G.clamp(Math.floor(gy), 0, GH - 2), fy = G.clamp(gy - y0, 0, 1);
        for (let px = 0; px < PW; px++) {
          const gx = px / S / CELL - 0.5;
          const x0 = G.clamp(Math.floor(gx), 0, GW - 2), fx = G.clamp(gx - x0, 0, 1);
          const i00 = y0 * GW + x0, i10 = i00 + 1, i01 = i00 + GW, i11 = i01 + 1;
          const bl = arr => (arr[i00] * (1 - fx) + arr[i10] * fx) * (1 - fy) + (arr[i01] * (1 - fx) + arr[i11] * fx) * fy;
          const f = bl(field);
          const nA = tget(px * 0.6, py * 0.6), nB = tget(px * 0.09 + 200, py * 0.7 + 100), nC = tget(px * 1.7 + 300, py * 1.7);
          let c;
          if (f > 0) {
            const m = bl(w.moist), h = f;
            c = mix3(parch, lush, smooth(0.38, 0.6, m + (nA - 0.5) * 0.15));
            c = mix3(c, forest, smooth(0.55, 0.7, m) * (1 - smooth(0.45, 0.6, h)));
            c = mix3(c, hill, smooth(0.38, 0.55, h + (nA - 0.5) * 0.1));
            c = mix3(c, mount, smooth(0.55, 0.72, h));
            c = mix3(c, snow, smooth(0.8, 0.93, h + (nB - 0.5) * 0.08));
            const mot = 0.86 + 0.26 * nA + (nB - 0.5) * 0.12;
            c = [c[0] * mot, c[1] * mot, c[2] * mot];
            if (f < 0.06) c = mix3(c, [228, 212, 168], (1 - f / 0.06) * 0.45);
            if (f < 0.018) c = mix3(c, [86, 64, 40], (1 - f / 0.018) * 0.85);
          } else {
            const s = bl(sd);
            c = mix3(shal, deep, Math.pow(G.clamp(s / 22, 0, 1), 0.7));
            for (const k of [1.6, 3.3, 5.4, 8]) {
              const dd = Math.abs(s - k + (nA - 0.5) * 0.5);
              if (dd < 0.22) c = mix3(c, [226, 230, 214], (1 - dd / 0.22) * 0.42 * (1 - k / 11));
            }
            const mot = 0.9 + 0.18 * nA + (nB - 0.5) * 0.16;
            c = [c[0] * mot, c[1] * mot, c[2] * mot];
            if (f > -0.012) c = mix3(c, [60, 50, 40], (1 + f / 0.012) * 0.7);
          }
          const g = 0.94 + 0.1 * nC;
          const o = (py * PW + px) * 4;
          d[o] = c[0] * g; d[o + 1] = c[1] * g; d[o + 2] = c[2] * g; d[o + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      // land mask for clipping overlays
      const mask = document.createElement('canvas'); mask.width = PW; mask.height = PH;
      const mctx = mask.getContext('2d'); const mimg = mctx.createImageData(PW, PH);
      for (let i = 0; i < PW * PH; i++) {
        const o = i * 4; const lum = d[o] + d[o + 1] + d[o + 2];
        mimg.data[o + 3] = 0;
      }
      // recompute land via field for mask (cheap sampling)
      for (let py = 0; py < PH; py++) {
        const gy = py / S / CELL - 0.5, y0 = G.clamp(Math.floor(gy), 0, GH - 2), fy = G.clamp(gy - y0, 0, 1);
        for (let px = 0; px < PW; px++) {
          const gx = px / S / CELL - 0.5, x0 = G.clamp(Math.floor(gx), 0, GW - 2), fx = G.clamp(gx - x0, 0, 1);
          const i00 = y0 * GW + x0;
          const f = (field[i00] * (1 - fx) + field[i00 + 1] * fx) * (1 - fy) + (field[i00 + GW] * (1 - fx) + field[i00 + GW + 1] * fx) * fy;
          if (f > 0) mimg.data[(py * PW + px) * 4 + 3] = 255;
        }
      }
      mctx.putImageData(mimg, 0, 0);
      this.landMask = mask;

      ctx.save(); ctx.scale(S, S);
      this.paintRivers(ctx);
      this.paintGlyphs(ctx);
      this.paintProvinceBorders(ctx);
      this.paintCompass(ctx);
      // vignette
      const vg = ctx.createRadialGradient(w.W / 2, w.H / 2, w.H * 0.35, w.W / 2, w.H / 2, w.W * 0.62);
      vg.addColorStop(0, 'rgba(60,40,20,0)'); vg.addColorStop(1, 'rgba(60,40,20,0.45)');
      ctx.fillStyle = vg; ctx.fillRect(0, 0, w.W, w.H);
      ctx.restore();
      this.staticCv = cv;
      this.ownerCv = document.createElement('canvas'); this.ownerCv.width = PW; this.ownerCv.height = PH;
      // sparkles in sea
      const r = new G.RNG(99); this.sparkles = [];
      for (let k = 0; k < 600 && this.sparkles.length < 140; k++) {
        const x = r.int(0, GW - 1), y = r.int(0, GH - 1), i = y * GW + x;
        if (!w.land[i] && w.seaDist[i] > 3) this.sparkles.push({ x: (x + 0.5) * CELL, y: (y + 0.5) * CELL, p: r.range(0, 6.28), s: r.range(0.6, 1.6) });
      }
      // ships following sea loops
      this.ships = [];
      for (let k = 0; k < 400 && this.ships.length < 3; k++) {
        const x = r.int(10, GW - 10), y = r.int(10, GH - 10), i = y * GW + x;
        if (!w.land[i] && w.seaDist[i] > 6 && w.seaDist[i] < 18) this.ships.push({ x: (x + 0.5) * CELL, y: (y + 0.5) * CELL, a: r.range(0, 6.28), sp: r.range(4, 8), rad: r.range(30, 60), p: r.range(0, 6.28) });
      }
    }

    paintRivers(ctx) {
      for (const path of this.world.rivers) {
        const pts = path.filter((_, i) => i % 3 === 0 || i === path.length - 1);
        for (const pass of [{ w: 4.2, c: 'rgba(70,60,40,0.55)' }, { w: 2.6, c: 'rgba(96,140,160,0.95)' }]) {
          ctx.beginPath();
          ctx.moveTo(pts[0][0], pts[0][1]);
          for (let i = 1; i < pts.length - 1; i++) {
            const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
            ctx.lineWidth = pass.w * (0.4 + 0.6 * i / pts.length);
            ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
          }
          ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
          ctx.strokeStyle = pass.c; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
        }
      }
    }

    paintGlyphs(ctx) {
      const w = this.world, { GW, GH, CELL } = w;
      const r = new G.RNG(1234);
      const glyphs = [];
      const step = 4;
      for (let y = 2; y < GH - 2; y += step) for (let x = 2; x < GW - 2; x += step) {
        const gx = x + r.int(-1, 1), gy = y + r.int(-1, 1), i = gy * GW + gx;
        if (!w.land[i] || w.seaDist[i] !== 0) continue;
        // skip near province centres (settlements)
        const wx = (gx + 0.5) * CELL, wy = (gy + 0.5) * CELL;
        if (w.provinces.some(p => (p.cx - wx) ** 2 + (p.cy - wy) ** 2 < 26 * 26)) continue;
        let coastNear = false;
        for (const m of [i - 2, i + 2, i - 2 * GW, i + 2 * GW]) if (!w.land[m]) coastNear = true;
        if (coastNear) continue;
        const h = w.height[i], m = w.moist[i];
        if (h > 0.6) glyphs.push({ t: 'mount', x: wx, y: wy, s: 0.8 + (h - 0.6) * 2 + r.range(0, 0.3), snow: h > 0.78 });
        else if (h > 0.44 && r.chance(0.7)) glyphs.push({ t: 'hill', x: wx, y: wy, s: 0.8 + r.range(0, 0.4) });
        else if (m > 0.55 && h < 0.47) { if (r.chance(0.9)) glyphs.push({ t: 'tree', x: wx, y: wy, s: 0.8 + r.range(0, 0.5) }); if (r.chance(0.6)) glyphs.push({ t: 'tree', x: wx + r.range(-6, 6), y: wy + r.range(2, 6), s: 0.7 + r.range(0, 0.4) }); }
        else if (m > 0.5 && h < 0.18 && r.chance(0.5)) glyphs.push({ t: 'marsh', x: wx, y: wy });
        else if (r.chance(0.08)) glyphs.push({ t: 'field', x: wx, y: wy, a: r.range(-0.5, 0.5) });
      }
      glyphs.sort((a, b) => a.y - b.y);
      const ink = 'rgba(62,46,28,0.85)';
      for (const g of glyphs) {
        ctx.save(); ctx.translate(g.x, g.y);
        if (g.t === 'mount') {
          const s = g.s * 9;
          ctx.beginPath(); ctx.moveTo(-s, 0); ctx.lineTo(0, -s * 1.25); ctx.lineTo(s, 0); ctx.closePath();
          ctx.fillStyle = '#b8ab92'; ctx.fill();
          ctx.beginPath(); ctx.moveTo(0, -s * 1.25); ctx.lineTo(s, 0); ctx.lineTo(s * 0.1, 0); ctx.lineTo(s * 0.2, -s * 0.5); ctx.closePath();
          ctx.fillStyle = 'rgba(80,66,50,0.55)'; ctx.fill();
          if (g.snow) { ctx.beginPath(); ctx.moveTo(-s * 0.32, -s * 0.85); ctx.lineTo(0, -s * 1.25); ctx.lineTo(s * 0.32, -s * 0.85); ctx.lineTo(s * 0.1, -s * 0.92); ctx.lineTo(-s * 0.08, -s * 0.8); ctx.closePath(); ctx.fillStyle = '#f4f1ea'; ctx.fill(); }
          ctx.beginPath(); ctx.moveTo(-s, 0); ctx.lineTo(0, -s * 1.25); ctx.lineTo(s, 0);
          ctx.strokeStyle = ink; ctx.lineWidth = 1.1; ctx.stroke();
          ctx.beginPath(); for (let k = 1; k < 4; k++) { ctx.moveTo(s * 0.15 * k, -s * 1.25 + s * 0.3 * k); ctx.lineTo(s * 0.15 * k + s * 0.2, -s * 1.25 + s * 0.3 * k + s * 0.25); } ctx.lineWidth = 0.6; ctx.stroke();
        } else if (g.t === 'hill') {
          const s = g.s * 7;
          ctx.beginPath(); ctx.moveTo(-s, 0); ctx.quadraticCurveTo(0, -s * 1.3, s, 0); ctx.fillStyle = 'rgba(160,136,92,0.6)'; ctx.fill();
          ctx.strokeStyle = ink; ctx.lineWidth = 1; ctx.stroke();
          ctx.beginPath(); ctx.moveTo(s * 0.2, -s * 0.5); ctx.quadraticCurveTo(s * 0.5, -s * 0.3, s * 0.7, -s * 0.05); ctx.lineWidth = 0.6; ctx.stroke();
        } else if (g.t === 'tree') {
          const s = g.s * 5;
          ctx.fillStyle = '#4a3420'; ctx.fillRect(-0.7, -s * 0.3, 1.4, s * 0.6);
          ctx.beginPath(); ctx.arc(0, -s * 0.9, s * 0.75, 0, Math.PI * 2); ctx.fillStyle = '#5d7a3e'; ctx.fill();
          ctx.beginPath(); ctx.arc(-s * 0.25, -s * 1.1, s * 0.4, 0, Math.PI * 2); ctx.fillStyle = 'rgba(160,184,110,0.6)'; ctx.fill();
          ctx.beginPath(); ctx.arc(0, -s * 0.9, s * 0.75, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(40,52,24,0.8)'; ctx.lineWidth = 0.8; ctx.stroke();
        } else if (g.t === 'marsh') {
          ctx.strokeStyle = 'rgba(60,80,60,0.8)'; ctx.lineWidth = 0.8; ctx.beginPath();
          for (let k = -2; k <= 2; k++) { ctx.moveTo(k * 2.5, 0); ctx.lineTo(k * 2.5 + k * 0.6, -5 - Math.abs(k)); }
          ctx.moveTo(-8, 1); ctx.lineTo(8, 1); ctx.stroke();
        } else if (g.t === 'field') {
          ctx.rotate(g.a); ctx.strokeStyle = 'rgba(120,96,50,0.5)'; ctx.lineWidth = 0.7; ctx.beginPath();
          for (let k = -2; k <= 2; k++) { ctx.moveTo(-8, k * 2.4); ctx.lineTo(8, k * 2.4); }
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    paintProvinceBorders(ctx) {
      const w = this.world, { GW, GH, CELL } = w;
      ctx.fillStyle = 'rgba(70,48,28,0.6)';
      for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) {
        const i = y * GW + x; const p = w.prov[i]; if (p < 0) continue;
        if (w.prov[i + 1] >= 0 && w.prov[i + 1] !== p && (x + y) % 1 === 0) { ctx.beginPath(); ctx.arc((x + 1) * CELL, (y + 0.5) * CELL, 0.95, 0, 6.29); ctx.fill(); }
        if (w.prov[i + GW] >= 0 && w.prov[i + GW] !== p) { ctx.beginPath(); ctx.arc((x + 0.5) * CELL, (y + 1) * CELL, 0.95, 0, 6.29); ctx.fill(); }
      }
    }

    paintCompass(ctx) {
      const w = this.world;
      const corners = [[150, 150], [w.W - 150, 150], [150, w.H - 150], [w.W - 150, w.H - 150]];
      let best = corners[0], bv = -1;
      for (const [x, y] of corners) { const i = Math.floor(y / w.CELL) * w.GW + Math.floor(x / w.CELL); const v = w.land[i] ? -1 : w.seaDist[i]; if (v > bv) { bv = v; best = [x, y]; } }
      const [cx, cy] = best;
      ctx.save(); ctx.translate(cx, cy);
      ctx.strokeStyle = 'rgba(60,40,20,0.7)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(0, 0, 58, 0, 6.29); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 52, 0, 6.29); ctx.stroke();
      for (let k = 0; k < 32; k++) { const a = k * Math.PI / 16; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 52, Math.sin(a) * 52); ctx.lineTo(Math.cos(a) * (k % 4 ? 55 : 58), Math.sin(a) * (k % 4 ? 55 : 58)); ctx.stroke(); }
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4 - Math.PI / 2, len = k % 2 ? 30 : 50;
        ctx.save(); ctx.rotate(a);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len, 0); ctx.lineTo(6, -6); ctx.closePath(); ctx.fillStyle = k === 0 ? '#9b2d2d' : 'rgba(70,50,30,0.85)'; ctx.fill();
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len, 0); ctx.lineTo(6, 6); ctx.closePath(); ctx.fillStyle = 'rgba(232,220,190,0.95)'; ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = 'rgba(60,40,20,0.9)'; ctx.font = 'bold 16px "IM Fell English SC", serif'; ctx.textAlign = 'center';
      ctx.fillText('N', 0, -64); ctx.fillText('S', 0, 76); ctx.fillText('E', 70, 5); ctx.fillText('W', -70, 5);
      ctx.restore();
      // sea serpent near opposite corner
      const opp = corners.find(c => { const i = Math.floor(c[1] / w.CELL) * w.GW + Math.floor(c[0] / w.CELL); return !w.land[i] && w.seaDist[i] > 10 && c !== best; });
      if (opp) {
        ctx.save(); ctx.translate(opp[0], opp[1]); ctx.strokeStyle = 'rgba(50,60,60,0.8)'; ctx.fillStyle = 'rgba(80,110,100,0.85)'; ctx.lineWidth = 1.2;
        for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(-30 + k * 22, 0, 9 - k, Math.PI, 0); ctx.fill(); ctx.stroke(); }
        ctx.beginPath(); ctx.moveTo(-42, 0); ctx.quadraticCurveTo(-52, -22, -40, -26); ctx.quadraticCurveTo(-34, -22, -38, -14); ctx.lineTo(-30, 0); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(26, 0); ctx.quadraticCurveTo(38, -10, 44, -2); ctx.stroke();
        ctx.fillStyle = '#e8dcc0'; ctx.beginPath(); ctx.arc(-42, -21, 1.5, 0, 6.29); ctx.fill();
        ctx.restore();
      }
    }

    buildClouds() {
      const r = new G.RNG(777); this.clouds = [];
      for (let k = 0; k < 7; k++) {
        const c = document.createElement('canvas'); c.width = 360; c.height = 180; const x = c.getContext('2d');
        for (let j = 0; j < 14; j++) {
          const cx = r.range(70, 290), cy = r.range(60, 120), rad = r.range(30, 60);
          const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad); g.addColorStop(0, 'rgba(255,252,244,0.55)'); g.addColorStop(1, 'rgba(255,252,244,0)');
          x.fillStyle = g; x.beginPath(); x.arc(cx, cy, rad, 0, 6.29); x.fill();
        }
        this.clouds.push({ cv: c, x: r.range(-200, this.world.W), y: r.range(0, this.world.H - 150), sp: r.range(5, 12), sc: r.range(0.9, 1.6) });
      }
    }

    buildProvinceEdges() {
      const w = this.world, { GW, GH, CELL } = w;
      this.edges = w.provinces.map(() => []);
      for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) {
        const i = y * GW + x, p = w.prov[i]; if (p < 0) continue;
        if (w.prov[i + 1] !== p) this.edges[p].push([(x + 1) * CELL, y * CELL, (x + 1) * CELL, (y + 1) * CELL]);
        if (w.prov[i - 1] !== p) this.edges[p].push([x * CELL, y * CELL, x * CELL, (y + 1) * CELL]);
        if (w.prov[i + GW] !== p) this.edges[p].push([x * CELL, (y + 1) * CELL, (x + 1) * CELL, (y + 1) * CELL]);
        if (w.prov[i - GW] !== p) this.edges[p].push([x * CELL, y * CELL, (x + 1) * CELL, y * CELL]);
      }
      this.edgePaths = this.edges.map(list => { const p = new Path2D(); for (const e of list) { p.moveTo(e[0], e[1]); p.lineTo(e[2], e[3]); } return p; });
    }

    // Watercolour realm tint: stronger pigment along borders.
    rebuildOwners() {
      const w = this.world, { GW, GH } = w, st = this.game.state;
      const small = document.createElement('canvas'); small.width = GW; small.height = GH;
      const sx = small.getContext('2d'); const img = sx.createImageData(GW, GH);
      const ownerOf = new Int16Array(GW * GH).fill(-2);
      for (let i = 0; i < GW * GH; i++) { const p = w.prov[i]; if (p >= 0) ownerOf[i] = st.provinces[p].owner; }
      const cols = {};
      const colFor = o => cols[o] || (cols[o] = hexRgb(this.game.factionColor(o)));
      for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
        const i = y * GW + x, o = ownerOf[i]; if (o === -2) continue;
        let edge = false;
        for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= GW || yy >= GH) continue;
          const oo = ownerOf[yy * GW + xx]; if (oo !== o && oo !== -2) { edge = true; break; }
        }
        const c = colFor(o), k = i * 4, neutral = o < 0;
        const dark = edge ? 0.75 : 1;
        img.data[k] = c[0] * dark; img.data[k + 1] = c[1] * dark; img.data[k + 2] = c[2] * dark;
        img.data[k + 3] = neutral ? (edge ? 40 : 16) : (edge ? 175 : 80);
      }
      sx.putImageData(img, 0, 0);
      const oc = this.ownerCv.getContext('2d');
      oc.clearRect(0, 0, this.ownerCv.width, this.ownerCv.height);
      oc.imageSmoothingEnabled = true; oc.imageSmoothingQuality = 'high';
      oc.filter = 'blur(2px)';
      oc.drawImage(small, 0, 0, this.ownerCv.width, this.ownerCv.height);
      oc.filter = 'none';
      oc.globalCompositeOperation = 'destination-in';
      oc.drawImage(this.landMask, 0, 0);
      oc.globalCompositeOperation = 'source-over';
      this.dirtyOwners = false;
    }

    // ---------- camera & input ----------
    resize() {
      const dpr = window.devicePixelRatio || 1;
      const r = this.cv.getBoundingClientRect();
      this.cv.width = Math.max(1, r.width * dpr); this.cv.height = Math.max(1, r.height * dpr);
      this.dpr = dpr; this.vw = r.width; this.vh = r.height;
      this.clampCam();
    }
    minScale() { return Math.min(this.vw / this.world.W, this.vh / this.world.H) * 0.95; }
    fit() { const s = this.minScale(); this.cam.s = s; this.cam.x = (this.vw - this.world.W * s) / 2; this.cam.y = (this.vh - this.world.H * s) / 2; }
    clampCam() {
      const c = this.cam, w = this.world;
      c.s = G.clamp(c.s, this.minScale(), 3.5);
      const mw = w.W * c.s, mh = w.H * c.s;
      c.x = mw < this.vw ? (this.vw - mw) / 2 : G.clamp(c.x, this.vw - mw - 40, 40);
      c.y = mh < this.vh ? (this.vh - mh) / 2 : G.clamp(c.y, this.vh - mh - 40, 40);
    }
    focusOn(pid, scale) {
      const p = this.world.provinces[pid]; const s = scale || Math.max(this.cam.s, this.minScale() * 1.8);
      this.camTarget = { s, x: this.vw / 2 - p.cx * s, y: this.vh / 2 - p.cy * s, t0: this.time };
    }
    toWorld(sx, sy) { return [(sx - this.cam.x) / this.cam.s, (sy - this.cam.y) / this.cam.s]; }
    provAt(wx, wy) {
      const w = this.world; const gx = Math.floor(wx / w.CELL), gy = Math.floor(wy / w.CELL);
      if (gx < 0 || gy < 0 || gx >= w.GW || gy >= w.GH) return -1;
      return w.prov[gy * w.GW + gx];
    }
    armyAt(wx, wy) {
      for (const a of this.game.state.armies) {
        if (a.size <= 0) continue;
        const pos = this.armyPos(a);
        if (Math.abs(wx - pos[0]) < 12 && wy < pos[1] + 6 && wy > pos[1] - 34) return a;
      }
      return null;
    }
    setupInput() {
      const cv = this.cv; let drag = null; const pts = new Map(); let pinch = null;
      cv.addEventListener('pointerdown', e => {
        cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.offsetX, e.offsetY]);
        if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: this.cam.s }; drag = null; }
        else drag = { x: e.offsetX, y: e.offsetY, cx: this.cam.x, cy: this.cam.y, moved: false };
        this.camTarget = null;
      });
      cv.addEventListener('pointermove', e => {
        if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.offsetX, e.offsetY]);
        if (pinch && pts.size === 2) {
          const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
          this.zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, pinch.s * d / pinch.d / this.cam.s); return;
        }
        if (drag) {
          const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
          if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
          if (drag.moved) { this.cam.x = drag.cx + dx; this.cam.y = drag.cy + dy; this.clampCam(); }
        } else {
          const [wx, wy] = this.toWorld(e.offsetX, e.offsetY);
          const p = this.provAt(wx, wy);
          const a = this.armyAt(wx, wy);
          this.hover = p >= 0 ? p : null; this.hoverArmy = a;
          cv.style.cursor = a || p >= 0 ? 'pointer' : 'grab';
          if (this.h.onHover) this.h.onHover(this.hover, e.clientX, e.clientY, a);
        }
      });
      const up = e => {
        pts.delete(e.pointerId);
        if (pts.size < 2) pinch = null;
        if (drag && !drag.moved) {
          const [wx, wy] = this.toWorld(e.offsetX, e.offsetY);
          const a = this.armyAt(wx, wy);
          const p = this.provAt(wx, wy);
          if (this.h.onClick) this.h.onClick(p >= 0 ? p : null, a);
        }
        drag = null;
      };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      cv.addEventListener('pointerleave', () => { this.hover = null; if (this.h.onHover) this.h.onHover(null); });
      cv.addEventListener('wheel', e => { e.preventDefault(); this.camTarget = null; this.zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
      cv.addEventListener('contextmenu', e => { e.preventDefault(); if (this.h.onRightClick) { const [wx, wy] = this.toWorld(e.offsetX, e.offsetY); const p = this.provAt(wx, wy); this.h.onRightClick(p >= 0 ? p : null); } });
    }
    zoomAt(sx, sy, f) {
      const c = this.cam; const ns = G.clamp(c.s * f, this.minScale(), 3.5);
      const [wx, wy] = this.toWorld(sx, sy);
      c.s = ns; c.x = sx - wx * ns; c.y = sy - wy * ns; this.clampCam();
    }

    // ---------- animation hooks ----------
    animateArmy(army, fromPid, toPid) {
      const a = this.world.provinces[fromPid], b = this.world.provinces[toPid];
      army._anim = { x0: a.cx, y0: a.cy, x1: b.cx, y1: b.cy, t0: this.time, dur: 0.9 };
    }
    battleEffect(pid, big = true) {
      const p = this.world.provinces[pid]; const r = new G.RNG(Math.floor(this.time * 1000));
      for (let k = 0; k < (big ? 26 : 10); k++) this.effects.push({ type: 'smoke', x: p.cx + r.range(-14, 14), y: p.cy + r.range(-8, 8), vx: r.range(-6, 6), vy: r.range(-14, -4), t0: this.time + r.range(0, 0.8), life: r.range(1.5, 3), r: r.range(4, 9) });
      for (let k = 0; k < 14; k++) this.effects.push({ type: 'spark', x: p.cx, y: p.cy, vx: r.range(-40, 40), vy: r.range(-50, -10), t0: this.time + r.range(0, 0.6), life: 0.7 });
    }
    floatText(pid, text, color) {
      const p = this.world.provinces[pid];
      this.floaters.push({ x: p.cx, y: p.cy - 20, text, color: color || '#f4e4b0', t0: this.time, life: 2.2 });
    }
    armyPos(a) {
      const p = this.world.provinces[a.prov];
      const stackIdx = this.game.state.armies.filter(o => o.prov === a.prov && o.size > 0).indexOf(a);
      let x = p.cx + 16 + stackIdx * 13, y = p.cy + 6;
      if (a._anim) {
        const t = G.clamp((this.time - a._anim.t0) / a._anim.dur, 0, 1); const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        x = G.lerp(a._anim.x0 + 16, x, e); y = G.lerp(a._anim.y0 + 6, y, e) - Math.sin(t * Math.PI) * 10;
        if (t >= 1) a._anim = null;
      }
      return [x, y];
    }

    // ---------- frame ----------
    loop(ts) {
      if (this.dead) return;
      const dt = this._last ? Math.min(0.05, (ts - this._last) / 1000) : 0.016; this._last = ts; this.time += dt;
      if (this.camTarget) {
        const c = this.cam, t = this.camTarget, k = 1 - Math.pow(0.002, dt);
        c.s += (t.s - c.s) * k; c.x += (t.x - c.x) * k; c.y += (t.y - c.y) * k; this.clampCam();
        if ((Math.abs(t.s - c.s) < 0.001 && Math.abs(t.x - c.x) < 0.5) || this.time - (t.t0 || 0) > 2.5) this.camTarget = null;
      }
      if (this.game.state && this.dirtyOwners) this.rebuildOwners();
      this.draw(dt);
      requestAnimationFrame(this._loop);
    }

    draw(dt) {
      const ctx = this.ctx, w = this.world, st = this.game.state, c = this.cam, T = this.time;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#2a2016'; ctx.fillRect(0, 0, this.cv.width, this.cv.height);
      ctx.setTransform(this.dpr * c.s, 0, 0, this.dpr * c.s, this.dpr * c.x, this.dpr * c.y);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.staticCv, 0, 0, w.W, w.H);
      if (!st) return;
      ctx.drawImage(this.ownerCv, 0, 0, w.W, w.H);
      // sparkles
      for (const s of this.sparkles) {
        const a = Math.max(0, Math.sin(T * 1.3 * s.s + s.p)); if (a < 0.3) continue;
        ctx.strokeStyle = `rgba(250,248,230,${(a - 0.3) * 0.9})`; ctx.lineWidth = 0.9;
        const ox = Math.sin(T * 0.4 + s.p) * 3;
        ctx.beginPath(); ctx.moveTo(s.x - 3 + ox, s.y); ctx.quadraticCurveTo(s.x + ox, s.y - 1.6, s.x + 3 + ox, s.y); ctx.stroke();
      }
      // ships
      for (const sh of this.ships) {
        const a = sh.a + T * sh.sp / sh.rad * 0.3;
        let x = sh.x + Math.cos(a) * sh.rad, y = sh.y + Math.sin(a) * sh.rad * 0.5;
        const i = Math.floor(y / w.CELL) * w.GW + Math.floor(x / w.CELL);
        if (w.land[i]) continue;
        this.drawShip(ctx, x, y + Math.sin(T * 2 + sh.p) * 0.8, Math.cos(a + Math.PI / 2) < 0 ? -1 : 1, T + sh.p);
      }
      // hover & selection outlines
      if (this.hover != null && this.hover !== this.selected) {
        ctx.strokeStyle = 'rgba(255,240,200,0.55)'; ctx.lineWidth = 1.5; ctx.stroke(this.edgePaths[this.hover]);
      }
      for (const pid of this.moveTargets) {
        const p = w.provinces[pid]; const pulse = 0.5 + 0.5 * Math.sin(T * 5);
        const enemy = st.provinces[pid].owner !== st.player;
        ctx.strokeStyle = enemy ? `rgba(220,60,40,${0.4 + pulse * 0.5})` : `rgba(120,220,120,${0.4 + pulse * 0.5})`;
        ctx.lineWidth = 2.2; ctx.stroke(this.edgePaths[pid]);
      }
      if (this.selected != null) {
        const pulse = 0.6 + 0.4 * Math.sin(T * 3);
        ctx.save(); ctx.shadowColor = '#ffd76a'; ctx.shadowBlur = 10 * c.s;
        ctx.strokeStyle = `rgba(255,215,106,${pulse})`; ctx.lineWidth = 3; ctx.stroke(this.edgePaths[this.selected]); ctx.restore();
      }
      // move arrows
      if (this.selectedArmy && this.moveTargets.length) {
        const a = this.selectedArmy, from = w.provinces[a.prov];
        for (const pid of this.moveTargets) {
          const to = w.provinces[pid];
          const dx = to.cx - from.cx, dy = to.cy - from.cy, L = Math.hypot(dx, dy);
          const ux = dx / L, uy = dy / L;
          const sx = from.cx + ux * 14, sy = from.cy + uy * 14, ex = to.cx - ux * 16, ey = to.cy - uy * 16;
          const mx = (sx + ex) / 2 - uy * L * 0.15, my = (sy + ey) / 2 + ux * L * 0.15;
          const enemy = st.provinces[pid].owner !== st.player;
          ctx.strokeStyle = enemy ? 'rgba(150,30,20,0.85)' : 'rgba(40,90,40,0.85)'; ctx.lineWidth = 2.4;
          ctx.setLineDash([6, 4]); ctx.lineDashOffset = -T * 20;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke(); ctx.setLineDash([]);
          const ang = Math.atan2(ey - my, ex - mx);
          ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - Math.cos(ang - 0.45) * 9, ey - Math.sin(ang - 0.45) * 9); ctx.lineTo(ex - Math.cos(ang + 0.45) * 9, ey - Math.sin(ang + 0.45) * 9); ctx.fill();
        }
      }
      // settlements, labels
      const showLabels = c.s > this.minScale() * 1.05;
      for (const p of w.provinces) {
        const sp = st.provinces[p.id];
        this.drawSettlement(ctx, p, sp, T);
        if (sp.unrest > 60 || st.armies.some(a => a.prov === p.id && a.owner === -1 && a.size > 0)) this.drawFire(ctx, p.cx - 16, p.cy - 2, T, sp.unrest);
      }
      if (showLabels || true) {
        const fs = G.clamp(11 / Math.sqrt(c.s / this.minScale()), 7, 12);
        ctx.font = `${fs}px "IM Fell English SC", Georgia, serif`; ctx.textAlign = 'center';
        for (const p of w.provinces) {
          const y = p.cy + 20;
          ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(240,228,196,0.85)'; ctx.strokeText(p.name, p.cx, y);
          ctx.fillStyle = '#3a2614'; ctx.fillText(p.name, p.cx, y);
        }
      }
      // armies
      for (const a of st.armies) if (a.size > 0) this.drawArmy(ctx, a, T);
      // effects
      this.effects = this.effects.filter(e => T - e.t0 < e.life);
      for (const e of this.effects) {
        const t = T - e.t0; if (t < 0) continue; const k = t / e.life;
        if (e.type === 'smoke') {
          ctx.fillStyle = `rgba(200,190,170,${0.55 * (1 - k)})`; ctx.beginPath(); ctx.arc(e.x + e.vx * t, e.y + e.vy * t, e.r * (1 + k * 1.5), 0, 6.29); ctx.fill();
        } else {
          ctx.fillStyle = `rgba(255,200,90,${1 - k})`; ctx.fillRect(e.x + e.vx * t, e.y + e.vy * t + 40 * t * t, 1.6, 1.6);
        }
      }
      this.floaters = this.floaters.filter(f => T - f.t0 < f.life);
      ctx.font = 'bold 13px "IM Fell English SC", serif'; ctx.textAlign = 'center';
      for (const f of this.floaters) {
        const k = (T - f.t0) / f.life;
        ctx.globalAlpha = 1 - k * k; ctx.lineWidth = 3; ctx.strokeStyle = '#2a1a0a';
        ctx.strokeText(f.text, f.x, f.y - k * 30); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y - k * 30); ctx.globalAlpha = 1;
      }
      // clouds (drift)
      for (const cl of this.clouds) {
        cl.x += cl.sp * dt; if (cl.x > w.W + 50) { cl.x = -360 * cl.sc; }
        ctx.globalAlpha = 0.55; ctx.drawImage(cl.cv, cl.x, cl.y, 360 * cl.sc, 180 * cl.sc); ctx.globalAlpha = 1;
      }
    }

    drawShip(ctx, x, y, dir, t) {
      ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1);
      ctx.fillStyle = '#5a3a1e'; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.quadraticCurveTo(0, 5, 9, 0); ctx.lineTo(7, -2); ctx.lineTo(-7, -2); ctx.fill();
      ctx.strokeStyle = '#2a1a0a'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, -15); ctx.stroke();
      ctx.fillStyle = '#efe6cc'; ctx.beginPath(); ctx.moveTo(0.5, -14); ctx.quadraticCurveTo(7 + Math.sin(t * 2), -8, 0.5, -3); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,240,230,0.7)'; ctx.beginPath(); ctx.moveTo(-14, 2); ctx.quadraticCurveTo(-11, 0, -9, 1.5); ctx.stroke();
      ctx.restore();
    }

    drawSettlement(ctx, p, sp, T) {
      const owner = sp.owner, col = this.game.factionColor(owner);
      const isCap = this.game.isCapital(p.id);
      ctx.save(); ctx.translate(p.cx, p.cy);
      const stone = '#d8ccb0', ink = '#3a2a18';
      ctx.strokeStyle = ink; ctx.lineWidth = 0.9;
      // shadow
      ctx.fillStyle = 'rgba(40,30,20,0.25)'; ctx.beginPath(); ctx.ellipse(1, 2, isCap ? 15 : 10, 3.5, 0, 0, 6.29); ctx.fill();
      if (isCap) {
        ctx.fillStyle = stone;
        ctx.fillRect(-10, -10, 20, 11); ctx.strokeRect(-10, -10, 20, 11);
        ctx.fillRect(-13, -16, 6, 17); ctx.strokeRect(-13, -16, 6, 17);
        ctx.fillRect(7, -16, 6, 17); ctx.strokeRect(7, -16, 6, 17);
        ctx.fillRect(-3.5, -22, 7, 12); ctx.strokeRect(-3.5, -22, 7, 12);
        ctx.fillStyle = col;
        for (const [x, y, ww] of [[-13, -19, 6], [7, -19, 6], [-3.5, -25, 7]]) { ctx.beginPath(); ctx.moveTo(x - 0.8, y + 3); ctx.lineTo(x + ww / 2, y - 4); ctx.lineTo(x + ww + 0.8, y + 3); ctx.closePath(); ctx.fill(); ctx.stroke(); }
        ctx.fillStyle = ink; ctx.fillRect(-2, -5, 4, 6);
        this.drawBanner(ctx, 0, -29, col, T, 1.2);
      } else {
        const dev = sp.dev;
        const houses = Math.min(1 + Math.floor(dev / 2), 4);
        for (let k = 0; k < houses; k++) {
          const hx = -7 + k * 4.5 - (houses - 1), hy = (k % 2) * 2;
          ctx.fillStyle = '#e4d6b4'; ctx.fillRect(hx - 2.5, hy - 5, 5, 5); ctx.strokeRect(hx - 2.5, hy - 5, 5, 5);
          ctx.fillStyle = '#9a4a2a'; ctx.beginPath(); ctx.moveTo(hx - 3.2, hy - 5); ctx.lineTo(hx, hy - 9); ctx.lineTo(hx + 3.2, hy - 5); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        if (sp.buildings.walls > 0 || sp.buildings.church > 0) {
          ctx.fillStyle = stone; ctx.fillRect(5, -12, 5, 12); ctx.strokeRect(5, -12, 5, 12);
          ctx.fillStyle = sp.buildings.church ? '#5a5a7a' : col; ctx.beginPath(); ctx.moveTo(4.3, -12); ctx.lineTo(7.5, -17); ctx.lineTo(10.7, -12); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        if (owner >= 0) this.drawBanner(ctx, -9, -10, col, T, 0.8);
      }
      ctx.restore();
    }

    drawBanner(ctx, x, y, col, T, s) {
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
      ctx.strokeStyle = '#2a1a0a'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 12); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 0);
      const segs = 6;
      for (let k = 0; k <= segs; k++) { const u = k / segs; ctx.lineTo(u * 10, Math.sin(T * 4 - u * 4 + x) * 1.4 * u); }
      for (let k = segs; k >= 0; k--) { const u = k / segs; ctx.lineTo(u * 10, 5 + Math.sin(T * 4 - u * 4 + x) * 1.4 * u - (k === segs ? 0 : 0)); }
      ctx.closePath(); ctx.fill(); ctx.lineWidth = 0.5; ctx.stroke();
      ctx.restore();
    }

    drawFire(ctx, x, y, T, unrest) {
      for (let k = 0; k < 3; k++) {
        const fl = Math.sin(T * 9 + k * 2) * 1.5;
        ctx.fillStyle = ['rgba(230,90,30,0.85)', 'rgba(250,160,50,0.85)', 'rgba(255,230,120,0.9)'][k];
        const s = 6 - k * 1.6;
        ctx.beginPath(); ctx.moveTo(x - s * 0.7, y); ctx.quadraticCurveTo(x - s, y - s, x + fl * 0.4, y - s * 2 - fl); ctx.quadraticCurveTo(x + s, y - s, x + s * 0.7, y); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = `rgba(80,70,60,${0.2 + 0.1 * Math.sin(T * 2)})`;
      ctx.beginPath(); ctx.arc(x + Math.sin(T) * 3, y - 18 - (T * 8 % 10), 4, 0, 6.29); ctx.fill();
    }

    drawArmy(ctx, a, T) {
      const [x, y] = this.armyPos(a);
      const col = a.owner < 0 ? G.D.REBEL_COLOR : this.game.factionColor(a.owner);
      const sel = this.selectedArmy === a;
      const moved = a.owner === this.game.state.player && a.moved;
      ctx.save(); ctx.translate(x, y);
      if (sel) { ctx.fillStyle = `rgba(255,215,106,${0.35 + 0.25 * Math.sin(T * 5)})`; ctx.beginPath(); ctx.ellipse(0, 1, 11, 4, 0, 0, 6.29); ctx.fill(); }
      ctx.fillStyle = 'rgba(30,20,10,0.35)'; ctx.beginPath(); ctx.ellipse(0, 1, 8, 2.5, 0, 0, 6.29); ctx.fill();
      // pole and pennant
      ctx.strokeStyle = '#2a1a0a'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -28); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, -28);
      for (let k = 0; k <= 5; k++) { const u = k / 5; ctx.lineTo(u * 12, -28 + Math.sin(T * 5 - u * 3 + a.id) * 1.6 * u + u * 2); }
      ctx.lineTo(0, -22); ctx.closePath(); ctx.fill(); ctx.stroke();
      // shield token
      ctx.fillStyle = moved ? '#8a8070' : col; ctx.strokeStyle = sel ? '#ffd76a' : '#2a1a0a'; ctx.lineWidth = sel ? 1.8 : 1.1;
      ctx.beginPath(); ctx.moveTo(-8, -18); ctx.lineTo(8, -18); ctx.lineTo(8, -10); ctx.quadraticCurveTo(8, -2, 0, 1); ctx.quadraticCurveTo(-8, -2, -8, -10); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f4ead0'; ctx.font = 'bold 8px Georgia, serif'; ctx.textAlign = 'center';
      const label = a.size >= 1000 ? (a.size / 1000).toFixed(1) + 'k' : String(a.size);
      ctx.fillText(label, 0, -8.5);
      ctx.restore();
    }
  }
  G.MapView = MapView;
})(window);
