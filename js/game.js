// Core simulation: realm state, economy, characters & dynasty, council, diplomacy, turn flow.
(function (G) {
  const D = G.D;
  const R = new G.RNG(Date.now() & 0xffffffff);
  G.R = R;
  const key = (a, b) => a < b ? `${a}:${b}` : `${b}:${a}`;

  class Game {
    constructor() { this.state = null; this.world = null; this.queue = []; this.listeners = {}; }
    on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
    emit(ev, ...a) { (this.listeners[ev] || []).forEach(f => f(...a)); }

    // ================= setup =================
    newGame(opts) {
      const seed = opts.seed || (Math.random() * 1e9) | 0;
      this.world = G.generateWorld(seed);
      const w = this.world, diff = D.DIFFICULTY[opts.difficulty || 'lord'];
      const st = this.state = {
        version: 1, seed, difficulty: opts.difficulty || 'lord', turn: 0, year: opts.startYear || 1066, player: 0,
        factions: [], provinces: [], armies: [], chars: {}, nextId: 1, council: {}, treaties: {}, truces: {}, warStart: {},
        tax: 1, actions: 3, maxActions: 3, cathedral: 0, cathedralCooldown: 0, log: [], modifiers: [], flags: {},
        stats: { battlesWon: 0, battlesLost: 0, conquered: 0, goldenYears: 0, rulers: 0 }, regnal: {}, gameOver: null, victoryShown: {},
        dynasty: { name: opts.dynasty, banner: opts.banner, founder: null, rulers: [] },
      };
      // provinces
      w.provinces.forEach(p => {
        const t = D.TERRAIN[p.terrain];
        const cap = Math.round(p.area / 85 * t.pop * 10) / 10 + 4;
        st.provinces.push({ id: p.id, owner: -1, pop: Math.round(cap * R.range(0.45, 0.6) * 10) / 10, popCap: cap, dev: R.int(1, 2),
          buildings: { farm: 0, lumber: 0, quarry: 0, market: 0, barracks: 0, walls: 0, church: 0 }, unrest: R.int(5, 20), garrison: R.int(150, 400), conquered: 0 });
      });
      // capitals: farthest-point sampling
      const nF = 5;
      const cands = w.provinces.filter(p => p.neighbors.length >= 3 && p.terrain !== 'mountains');
      const caps = [cands[R.int(0, cands.length - 1)]];
      while (caps.length < nF) {
        let best = null, bd = -1;
        for (const c of cands) { const d = Math.min(...caps.map(k => (k.cx - c.cx) ** 2 + (k.cy - c.cy) ** 2)); if (d > bd) { bd = d; best = c; } }
        caps.push(best);
      }
      R.shuffle(caps);
      const templates = R.shuffle(D.FACTION_TEMPLATES.slice()).slice(0, nF - 1);
      const charges = ['star', 'tower', 'crescent', 'roundel', null];
      for (let i = 0; i < nF; i++) {
        const isP = i === 0;
        const tpl = isP ? { name: opts.kingdom, color: opts.color, banner: opts.banner.pattern, personality: 'player' } : templates[i - 1];
        const dynName = isP ? opts.dynasty : R.pick(D.DYNASTY_NAMES.filter(n => n !== opts.dynasty && !st.factions.some(f => f.dynasty === n)));
        const f = {
          id: i, name: tpl.name, color: tpl.color, banner: tpl.banner, charge: isP ? opts.banner.charge : charges[i % charges.length], personality: tpl.personality,
          isPlayer: isP, alive: true, capital: caps[i].id, dynasty: dynName, ruler: null, heir: null,
          res: { gold: Math.round(220 * (isP ? diff.startMul : diff.aiMul)), food: 180, wood: 120, stone: 80, men: 900 },
          prestige: isP ? 50 : 40, stability: 60, rel: isP ? 0 : R.int(-10, 25), relations: {}, unrestMod: 0,
        };
        st.factions.push(f);
        st.provinces[caps[i].id].owner = i;
        st.provinces[caps[i].id].dev = 3; st.provinces[caps[i].id].buildings.walls = 1; st.provinces[caps[i].id].pop = st.provinces[caps[i].id].popCap * 0.7;
      }
      // grow realms
      for (let round = 0; round < 2; round++) for (const f of st.factions) {
        const own = st.provinces.filter(p => p.owner === f.id);
        const opts2 = [];
        own.forEach(p => w.provinces[p.id].neighbors.forEach(nb => { if (st.provinces[nb].owner === -1 && !caps.some(c => c.id === nb)) opts2.push(nb); }));
        if (opts2.length) { const nb = R.pick(opts2); st.provinces[nb].owner = f.id; }
        if (round === 1 && f.isPlayer && opts2.length > 1) { const nb = R.pick(opts2.filter(x => st.provinces[x].owner === -1)); if (nb != null) st.provinces[nb].owner = f.id; }
      }
      st.factions.forEach(f => st.factions.forEach(o => { if (o.id !== f.id) f.relations[o.id] = R.int(-15, 20); }));
      // rulers and families
      for (const f of st.factions) this.foundFamily(f, f.isPlayer ? opts : null);
      // council
      for (const role of Object.keys(D.COUNCIL_ROLES)) st.council[role] = this.makeNoble(role).id;
      // armies
      for (const f of st.factions) {
        this.addArmy(f.id, f.capital, f.isPlayer ? 600 : Math.round(600 * diff.aiMul), f.isPlayer ? st.council.marshal : null);
      }
      st.provinces.forEach(p => { if (p.owner >= 0) p.garrison = this.garrisonCap(p); });
      this.recalcActions();
      this.log(`The reign of ${this.fullName(this.ruler())} begins. The chronicles of ${opts.kingdom} are opened.`, 'major');
      return st;
    }

    foundFamily(f, opts) {
      const st = this.state;
      const male = opts ? opts.rulerSex !== 'F' : R.chance(0.85);
      const rAge = opts ? 26 : R.int(24, 55);
      const ruler = this.makeChar({ sex: male ? 'M' : 'F', name: opts ? opts.ruler : null, born: st.year - rAge, dynasty: f.dynasty, fid: f.id, gen: 1 });
      if (opts) { ruler.traits = [opts.trait || R.pick(D.BIRTH_TRAITS)]; ruler.stats = { dip: 8, mar: 8, stw: 8, int: 8 }; ruler.stats[opts.focus || 'mar'] += 4; }
      f.ruler = ruler.id;
      this.crown(f, ruler, true);
      const spouse = this.makeChar({ sex: male ? 'F' : 'M', born: st.year - rAge + R.int(-4, 2), dynasty: R.pick(D.DYNASTY_NAMES), fid: f.id });
      this.marry(ruler, spouse);
      const nKids = opts ? 1 : R.int(0, 3);
      for (let k = 0; k < nKids; k++) {
        const age = opts ? 3 : R.int(0, Math.max(0, rAge - 20));
        const mom = male ? spouse : ruler, dad = male ? ruler : spouse;
        this.makeChild(dad, mom, st.year - age, f);
      }
      if (opts) st.dynasty.founder = ruler.id;
    }

    makeChar(o) {
      const st = this.state;
      const sex = o.sex || (R.chance(0.5) ? 'M' : 'F');
      const ch = {
        id: st.nextId++, name: o.name || R.pick(sex === 'M' ? D.MALE_NAMES : D.FEMALE_NAMES), sex, born: o.born, died: null, dynasty: o.dynasty || R.pick(D.DYNASTY_NAMES),
        fid: o.fid != null ? o.fid : null, father: o.father || null, mother: o.mother || null, spouse: null, children: [],
        traits: o.traits || (R.chance(0.8) ? [R.pick(D.BIRTH_TRAITS)] : []), stats: o.stats || { dip: R.int(3, 12), mar: R.int(3, 12), stw: R.int(3, 12), int: R.int(3, 12) },
        health: R.int(4, 8), loyalty: R.int(45, 80), look: R.int(1, 1e9), gen: o.gen || 0, education: o.education || null, epithet: null, wins: 0, cause: null,
      };
      if (R.chance(0.25) && ch.traits.length < 2) { const t = R.pick(D.BIRTH_TRAITS); if (!ch.traits.includes(t) && D.TRAITS[t].opposite !== ch.traits[0]) ch.traits.push(t); }
      st.chars[ch.id] = ch;
      return ch;
    }
    makeNoble(role) {
      const age = R.int(24, 55);
      const sex = role === 'chaplain' ? 'M' : R.chance(0.8) ? 'M' : 'F';
      const ch = this.makeChar({ sex, born: this.state.year - age, fid: null });
      if (role) { const s = D.COUNCIL_ROLES[role].stat; ch.stats[s] = G.clamp(ch.stats[s] + R.int(2, 7), 0, 20); }
      return ch;
    }
    makeChild(dad, mom, born, f) {
      const ch = this.makeChar({ born, dynasty: dad.dynasty, fid: f ? f.id : dad.fid, father: dad.id, mother: mom.id, gen: Math.max(dad.gen || 0, mom.gen || 0) + ((dad.gen || mom.gen) ? 1 : 0), traits: [] });
      if (!dad.gen && mom.gen) ch.dynasty = mom.dynasty; // matrilineal if mother of the line
      const inh = [];
      for (const p of [dad, mom]) for (const t of p.traits) if (R.chance(0.25) && D.BIRTH_TRAITS.includes(t)) inh.push(t);
      if (R.chance(0.45)) inh.push(R.pick(D.BIRTH_TRAITS));
      if (R.chance(0.03)) inh.push('genius'); else if (R.chance(0.03)) inh.push('slow');
      for (const t of inh) if (!ch.traits.includes(t) && !ch.traits.some(x => D.TRAITS[x].opposite === t) && ch.traits.length < 3) ch.traits.push(t);
      for (const s of ['dip', 'mar', 'stw', 'int']) ch.stats[s] = G.clamp(Math.round((dad.stats[s] + mom.stats[s]) / 2 * 0.6 + R.int(0, 6)), 1, 14);
      dad.children.push(ch.id); mom.children.push(ch.id);
      return ch;
    }
    marry(a, b) { a.spouse = b.id; b.spouse = a.id; }
    crown(f, ch, initial) {
      const st = this.state;
      f.ruler = ch.id; ch.fid = f.id;
      if (f.isPlayer) {
        st.regnal[ch.name] = (st.regnal[ch.name] || 0) + 1; ch.regnal = st.regnal[ch.name];
        st.dynasty.rulers.push(ch.id); ch.reignStart = st.year; st.stats.rulers++;
        ch.conquests = 0;
      }
      f.heir = null;
    }

    // ================= helpers =================
    ch(id) { return id != null ? this.state.chars[id] : null; }
    player() { return this.state.factions[this.state.player]; }
    ruler(fid) { const f = fid == null ? this.player() : this.state.factions[fid]; return this.ch(f.ruler); }
    age(c) { return (c.died || this.state.year) - c.born; }
    alive(c) { return c && !c.died; }
    stat(c, s) {
      if (!c) return 0;
      let v = c.stats[s];
      for (const t of c.traits) { const T = D.TRAITS[t]; if (!T) continue; v += (T[s] || 0) + (T.all || 0); }
      const a = this.age(c);
      if (a < 16) v = Math.round(v * (0.3 + a / 16 * 0.5));
      if (a > 65) v -= Math.floor((a - 65) / 5);
      return G.clamp(v, 0, 30);
    }
    loyalty(c) {
      let v = c.loyalty; for (const t of c.traits) v += D.TRAITS[t].loyalty || 0;
      const stb = this.player().stability; v += (stb - 50) / 3;
      if (c.dynasty === this.state.dynasty.name) v += 10;
      return G.clamp(Math.round(v), 0, 100);
    }
    title(c) {
      const f = c.fid != null ? this.state.factions[c.fid] : null;
      if (f && f.ruler === c.id) {
        const kind = f.name.split(' of ')[0];
        const map = { Kingdom: ['King', 'Queen'], Duchy: ['Duke', 'Duchess'], Margravate: ['Margrave', 'Margravine'], Principality: ['Prince', 'Princess'], Jarldom: ['Jarl', 'Jarl'], Empire: ['Emperor', 'Empress'], Realm: ['High King', 'High Queen'] };
        const t = map[kind] || ['Lord', 'Lady'];
        return c.sex === 'M' ? t[0] : t[1];
      }
      return '';
    }
    roman(n) { return ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][n] || n; }
    fullName(c) {
      if (!c) return '—';
      let n = c.name;
      if (c.regnal) n += ' ' + this.roman(c.regnal);
      if (c.epithet) n += ' ' + c.epithet;
      const t = this.title(c);
      return (t ? t + ' ' : '') + n;
    }
    shortName(c) { return c ? c.name + (c.regnal ? ' ' + this.roman(c.regnal) : '') + (c.epithet ? ' ' + c.epithet : '') : '—'; }
    factionColor(o) { return o >= 0 ? this.state.factions[o].color : D.NEUTRAL_COLOR; }
    factionName(o) { return o >= 0 ? this.state.factions[o].name : 'Free Lords'; }
    isCapital(pid) { return this.state.factions.some(f => f.alive && f.capital === pid); }
    log(text, type = 'info') { this.state.log.unshift({ year: this.state.year, text, type }); if (this.state.log.length > 300) this.state.log.pop(); }
    treaty(a, b) { return this.state.treaties[key(a, b)] || null; }
    setTreaty(a, b, t) { if (t) this.state.treaties[key(a, b)] = t; else delete this.state.treaties[key(a, b)]; if (t === 'war') this.state.warStart[key(a, b)] = { year: this.state.year, gainA: 0, a, b }; }
    atWar(a, b) { if (a === b) return false; if (a < 0 || b < 0) return true; return this.treaty(a, b) === 'war'; }
    hostile(a, b) { return a !== b && (a < 0 || b < 0 || this.atWar(a, b)); }
    truce(a, b) { return this.state.truces[key(a, b)] || 0; }
    provincesOf(fid) { return this.state.provinces.filter(p => p.owner === fid); }
    neighborsOf(fid) {
      const s = new Set();
      for (const p of this.provincesOf(fid)) for (const n of this.world.provinces[p.id].neighbors) { const o = this.state.provinces[n].owner; if (o !== fid) s.add(o); }
      return [...s];
    }
    strength(fid) {
      let s = 0; for (const a of this.state.armies) if (a.owner === fid) s += a.size * (1 + a.xp * 0.1);
      for (const p of this.provincesOf(fid)) s += p.garrison * 0.25;
      return Math.round(s);
    }
    hasMod(id) { return this.state.modifiers.some(m => m.id === id); }
    addMod(id, name, turns, desc) { const st = this.state; const m = st.modifiers.find(x => x.id === id); if (m) m.turns = Math.max(m.turns, turns); else st.modifiers.push({ id, name, turns, desc }); }
    rel(fid) { return Math.round(this.state.factions[fid].rel); }
    addRel(fid, v) { const f = this.state.factions[fid]; f.rel = G.clamp(f.rel + v, -100, 100); }

    // dynasty members of the player at court (alive)
    dynastyMembers() { const name = this.state.dynasty.name; return Object.values(this.state.chars).filter(c => c.dynasty === name && c.gen > 0 && this.alive(c)); }
    court() {
      const st = this.state, out = new Set();
      const r = this.ruler(); out.add(r.id); if (r.spouse && this.alive(this.ch(r.spouse))) out.add(r.spouse);
      for (const c of this.dynastyMembers()) if (c.fid === st.player) { out.add(c.id); if (c.spouse && this.alive(this.ch(c.spouse)) && this.ch(c.spouse).fid === st.player) out.add(c.spouse); }
      return [...out].map(id => this.ch(id));
    }

    // ================= succession =================
    lineOfSuccession(fid) {
      const st = this.state, f = st.factions[fid == null ? st.player : fid];
      const r = this.ch(f.ruler);
      const elig = c => c && this.alive(c) && c.fid === f.id && c.id !== r.id && c.dynasty === r.dynasty;
      const sortKids = ids => ids.map(id => this.ch(id)).filter(elig).sort((a, b) => (a.sex === b.sex ? a.born - b.born : (a.sex === 'M' ? -1 : 1)));
      const line = [];
      if (f.heir && elig(this.ch(f.heir))) line.push(this.ch(f.heir));
      const visit = (c, depth) => { if (depth > 4) return; for (const k of sortKids(c.children)) { if (!line.includes(k)) line.push(k); visit(k, depth + 1); } };
      visit(r, 0);
      // siblings and their lines
      if (r.father) { const dad = this.ch(r.father); for (const s of sortKids(dad.children)) { if (!line.includes(s)) line.push(s); visit(s, 1); } }
      // any other dynasty member at court
      Object.values(st.chars).filter(c => elig(c) && !line.includes(c)).sort((a, b) => a.born - b.born).forEach(c => line.push(c));
      return line;
    }
    heir(fid) { return this.lineOfSuccession(fid)[0] || null; }

    // ================= economy =================
    garrisonCap(p) { return Math.round(120 + p.pop * 12 + p.buildings.walls * 180 + (this.isCapital(p.id) ? 200 : 0)); }
    councilStat(role) { const c = this.ch(this.state.council[role]); return c && this.alive(c) ? this.stat(c, D.COUNCIL_ROLES[role].stat) : 0; }
    provinceIncome(pid, fid) {
      const st = this.state, p = st.provinces[pid], w = this.world.provinces[pid], t = D.TERRAIN[w.terrain];
      const owner = fid != null ? fid : p.owner;
      const isP = owner === st.player;
      const b = p.buildings;
      const stw = isP ? this.councilStat('steward') : 8;
      const ecoMul = 1 + stw * 0.02 + (isP && this.hasMod('golden_harvest') ? 0.15 : 0) - (isP && this.hasMod('plague') ? 0.25 : 0);
      const unrestMul = 1 - p.unrest / 200;
      const tax = isP ? D.TAX_LEVELS[st.tax].gold : 1;
      const harvest = isP ? (this.hasMod('bad_harvest') ? 0.6 : this.hasMod('golden_harvest') ? 1.3 : 1) : 1;
      const occ = p.conquered > 0 ? 0.6 : 1;
      return {
        gold: p.pop * t.gold * (0.6 + p.dev * 0.22) * 2.1 * tax * (1 + 0.25 * b.market) * ecoMul * unrestMul * occ + (this.isCapital(pid) ? 25 : 0),
        food: p.pop * t.food * 1.9 * (1 + 0.5 * b.farm) * harvest * unrestMul,
        wood: p.pop * t.wood * 1.5 * (1 + 0.6 * b.lumber) * unrestMul,
        stone: p.pop * t.stone * 1.5 * (1 + 0.6 * b.quarry) * unrestMul,
        men: p.pop * 9 * (1 + 0.35 * b.barracks) * occ,
        foodUse: p.pop * 3.0,
      };
    }
    realmIncome(fid) {
      fid = fid == null ? this.state.player : fid;
      const tot = { gold: 0, food: 0, wood: 0, stone: 0, men: 0, foodUse: 0, armyGold: 0, armyFood: 0, maxMen: 0 };
      for (const p of this.provincesOf(fid)) {
        const inc = this.provinceIncome(p.id, fid);
        for (const k in inc) tot[k] += inc[k];
        tot.maxMen += p.pop * 70 * (1 + 0.3 * p.buildings.barracks);
      }
      for (const a of this.state.armies) if (a.owner === fid) { tot.armyGold += a.size / 100 * 2.4; tot.armyFood += a.size / 100 * 2.2; }
      tot.netGold = tot.gold - tot.armyGold; tot.netFood = tot.food - tot.foodUse - tot.armyFood;
      return tot;
    }
    unrestTarget(p) {
      const st = this.state; const f = this.player();
      let u = 12 + D.TAX_LEVELS[st.tax].unrest;
      if (p.conquered > 0) u += 10 + p.conquered * 2.5;
      if (f.stability < 45) u += (45 - f.stability) * 0.5;
      u -= p.buildings.church * 7;
      u -= Math.min(15, p.garrison / 60);
      u -= this.councilStat('chaplain') * 0.6;
      const r = this.ruler(); for (const t of r.traits) u += D.TRAITS[t].unrest || 0;
      if (this.hasMod('famine')) u += 18;
      if (this.hasMod('plague')) u += 8;
      if (this.hasMod('festival')) u -= 10;
      if (this.hasMod('heresy')) u += 10;
      if (this.isCapital(p.id)) u -= 8;
      if (this.hasMod('regency')) u += 6;
      return G.clamp(u, 0, 100);
    }

    buildCost(pid, b) {
      const p = this.state.provinces[pid], lvl = p.buildings[b] || 0; const base = D.BUILDINGS[b].cost; const m = 1 + lvl * 1.1;
      const out = {}; for (const k in base) out[k] = Math.round(base[k] * m); return out;
    }
    afford(cost, f) { f = f || this.player(); return Object.keys(cost).every(k => (f.res[k] || 0) >= cost[k]); }
    pay(cost, f) { f = f || this.player(); for (const k in cost) f.res[k] -= cost[k]; }
    canBuild(pid, b) {
      const p = this.state.provinces[pid];
      if (p.owner !== this.state.player) return 'Not your province';
      if (p.buildings[b] >= 3) return 'Fully built';
      if (p.builtThisTurn) return 'Already building here this year';
      if (!this.afford(this.buildCost(pid, b))) return 'Not enough resources';
      return null;
    }
    build(pid, b) {
      const err = this.canBuild(pid, b); if (err) return { ok: false, msg: err };
      const p = this.state.provinces[pid];
      this.pay(this.buildCost(pid, b)); p.buildings[b]++; p.builtThisTurn = true;
      if (b === 'market') p.dev = Math.min(9, p.dev + 1);
      if (b === 'walls') p.garrison += 150;
      if (b === 'church') this.player().prestige += 5;
      this.log(`${D.BUILDINGS[b].name} raised in ${this.world.provinces[pid].name}.`);
      return { ok: true };
    }
    cathedralInfo() {
      const st = this.state; if (st.cathedral >= D.CATHEDRAL_STAGES.length) return null;
      return D.CATHEDRAL_STAGES[st.cathedral];
    }
    buildCathedral() {
      const st = this.state, stg = this.cathedralInfo();
      if (!stg) return { ok: false, msg: 'Complete' };
      if (st.cathedralCooldown > 0) return { ok: false, msg: `Masons still at work (${st.cathedralCooldown} yr)` };
      if (st.actions < 1) return { ok: false, msg: 'No royal actions left' };
      if (!this.afford(stg.cost)) return { ok: false, msg: 'Not enough resources' };
      this.pay(stg.cost); st.actions--; st.cathedral++; st.cathedralCooldown = 2;
      this.player().prestige += 40; this.player().stability = Math.min(100, this.player().stability + 5);
      this.log(`The Great Cathedral: ${stg.name} completed.`, 'major');
      return { ok: true };
    }

    // ================= armies =================
    addArmy(owner, prov, size, commander) {
      const st = this.state;
      const a = { id: st.nextId++, owner, prov, size: Math.round(size), xp: 0, commander: commander || null, moved: false, mp: 2 };
      st.armies.push(a); return a;
    }
    recruitCost(n) { const m = 1 - this.councilStat('marshal') * 0.015; return { gold: Math.round(n / 100 * 28 * m), men: n }; }
    recruit(pid, n) {
      const st = this.state, f = this.player(), p = st.provinces[pid];
      if (p.owner !== st.player) return { ok: false, msg: 'Not your province' };
      if (p.conquered > 3) return { ok: false, msg: 'The locals will not take up arms for you yet' };
      const c = this.recruitCost(n);
      if (f.res.gold < c.gold) return { ok: false, msg: 'Not enough gold' };
      if (f.res.men < c.men) return { ok: false, msg: 'Not enough manpower' };
      f.res.gold -= c.gold; f.res.men -= c.men;
      let a = st.armies.find(x => x.owner === st.player && x.prov === pid && x.size > 0);
      const xp = Math.min(2, p.buildings.barracks * 0.5);
      if (a) { a.xp = (a.xp * a.size + xp * n) / (a.size + n); a.size += n; }
      else { a = this.addArmy(st.player, pid, n, null); a.xp = xp; a.moved = true; a.mp = 0; if (!st.armies.some(x => x.owner === st.player && x.commander === st.council.marshal && x !== a)) a.commander = st.council.marshal; }
      return { ok: true, army: a };
    }
    commanderOf(a) { return this.ch(a.commander); }
    armyMoveTargets(a) {
      if (a.owner !== this.state.player || a.mp <= 0) return [];
      const st = this.state;
      return this.world.provinces[a.prov].neighbors.filter(n => {
        const o = st.provinces[n].owner;
        if (o === st.player || o === -1) return true;
        const t = this.treaty(st.player, o);
        return t === 'war' || t === 'alliance';
      });
    }
    isAttack(a, pid) {
      const st = this.state, o = st.provinces[pid].owner;
      if (this.hostile(a.owner, o) && (o === -1 ? true : this.atWar(a.owner, o))) return true;
      return st.armies.some(x => x.prov === pid && x.size > 0 && this.hostile(a.owner, x.owner));
    }
    moveArmy(a, pid) {
      const st = this.state;
      if (!this.armyMoveTargets(a).includes(pid)) return { ok: false };
      const from = a.prov;
      if (this.isAttack(a, pid)) {
        const rep = this.battle(a, pid);
        a.mp = 0; a.moved = true;
        return { ok: true, battle: rep, from };
      }
      a.prov = pid; a.mp -= 1; if (a.mp <= 0) a.moved = true;
      // merge with friendly army
      const other = st.armies.find(x => x !== a && x.owner === a.owner && x.prov === pid && x.size > 0);
      if (other) { other.xp = (other.xp * other.size + a.xp * a.size) / (other.size + a.size); other.size += a.size; other.mp = Math.min(other.mp, a.mp); other.moved = other.mp <= 0; if (!other.commander) other.commander = a.commander; a.size = 0; this.cleanup(); return { ok: true, merged: other, from }; }
      return { ok: true, from };
    }
    splitArmy(a) {
      if (a.size < 200) return null;
      const half = Math.floor(a.size / 2 / 10) * 10; a.size -= half;
      const b = this.addArmy(a.owner, a.prov, half, null); b.xp = a.xp; b.mp = a.mp; b.moved = a.moved; return b;
    }
    disband(a) { const f = this.state.factions[a.owner]; if (f) f.res.men += Math.round(a.size * 0.7); a.size = 0; this.cleanup(); }
    cleanup() { this.state.armies = this.state.armies.filter(a => a.size > 0); }

    // Battle resolution. Returns a report.
    battle(att, pid) {
      const st = this.state, p = st.provinces[pid], wp = this.world.provinces[pid], t = D.TERRAIN[wp.terrain];
      const defOwner = p.owner;
      const defArmies = st.armies.filter(x => x.prov === pid && x.size > 0 && this.hostile(att.owner, x.owner));
      const defSide = defArmies.length ? defArmies[0].owner : defOwner;
      const useGarrison = this.hostile(att.owner, defOwner);
      const garrison = useGarrison ? p.garrison : 0;
      const ac = this.commanderOf(att), dc = defArmies.length ? this.commanderOf(defArmies[0]) : null;
      const aMar = ac ? this.stat(ac, 'mar') : 5, dMar = dc ? this.stat(dc, 'mar') : 5;
      const marshalBonus = att.owner === st.player ? this.councilStat('marshal') * 0.01 : 0.08;
      const defMarshal = defSide === st.player ? this.councilStat('marshal') * 0.01 : 0.08;
      const aiMul = o => (o >= 0 && o !== st.player) ? D.DIFFICULTY[st.difficulty].aiMul : 1;
      const attSize = att.size;
      const defSize = defArmies.reduce((s, x) => s + x.size, 0);
      // allies send auxiliaries when the player defends
      let allyBonus = 1;
      if (defSide === st.player) for (const f of st.factions) if (f.alive && !f.isPlayer && this.treaty(f.id, st.player) === 'alliance') allyBonus += 0.15;
      const rA = R.range(0.75, 1.25), rD = R.range(0.75, 1.25);
      const atk = attSize * (1 + att.xp * 0.12) * (1 + aMar * 0.04 + marshalBonus) * rA * Math.sqrt(aiMul(att.owner));
      const defArmyPow = defArmies.reduce((s, x) => s + x.size * (1 + x.xp * 0.12), 0);
      const def = (defArmyPow * (1 + dMar * 0.04 + defMarshal) + garrison * 1.1) * t.defense * (1 + p.buildings.walls * 0.3) * rD * allyBonus * Math.sqrt(aiMul(defSide));
      const attWin = atk > def;
      const ratio = attWin ? def / atk : atk / def;
      const rep = { pid, province: wp.name, attacker: att.owner, defender: defSide, attSize, defSize: defSize + garrison, garrison, attWin, atk: Math.round(atk), def: Math.round(def),
        attCommander: ac ? ac.id : null, defCommander: dc ? dc.id : null, terrain: t.name, walls: p.buildings.walls, events: [], captured: false };
      const winLoss = R.range(0.12, 0.3) * (0.4 + ratio), loseLoss = R.range(0.45, 0.75);
      if (attWin) {
        rep.attLoss = Math.round(attSize * winLoss);
        rep.defLoss = Math.round(defSize * loseLoss + garrison);
        att.size -= rep.attLoss; att.xp = Math.min(3, att.xp + 0.3);
        for (const d of defArmies) {
          d.size = Math.round(d.size * (1 - loseLoss));
          // retreat
          const retreat = this.world.provinces[pid].neighbors.filter(n => st.provinces[n].owner === d.owner);
          if (d.size > 50 && retreat.length) { d.prov = R.pick(retreat); d.moved = true; d.mp = 0; rep.events.push('The defenders retreated in disarray.'); }
          else d.size = 0;
        }
        p.garrison = 0;
        att.prov = pid;
        if (defOwner !== att.owner && !st.armies.some(x => x.prov === pid && x.size > 0 && this.hostile(att.owner, x.owner) && x !== att)) {
          this.capture(pid, att.owner, defOwner); rep.captured = true;
        }
      } else {
        rep.attLoss = Math.round(attSize * loseLoss);
        rep.defLoss = Math.round((defSize + garrison) * winLoss);
        att.size -= rep.attLoss;
        const lossFrac = (defSize + garrison) ? rep.defLoss / (defSize + garrison) : 0;
        for (const d of defArmies) { d.size = Math.round(d.size * (1 - lossFrac)); d.xp = Math.min(3, d.xp + 0.3); }
        p.garrison = Math.max(0, Math.round(p.garrison * (1 - lossFrac)));
      }
      // commanders
      const fate = (c, won, side) => {
        if (!c || !this.alive(c)) return;
        const roll = R.next();
        const brave = c.traits.includes('brave') ? 1.5 : c.traits.includes('craven') ? 0.4 : 1;
        if (roll < (won ? 0.03 : 0.1) * brave) { this.kill(c, `slain at the Battle of ${wp.name}`); rep.events.push(`${this.shortName(c)} was slain in the fighting!`); }
        else if (roll < (won ? 0.1 : 0.22) * brave && !c.traits.includes('wounded')) { c.traits.push('wounded'); rep.events.push(`${this.shortName(c)} was grievously wounded.`); }
        else if (won) { c.wins = (c.wins || 0) + 1; if (c.wins >= 3 && !c.traits.includes('warrior')) { c.traits.push('warrior'); rep.events.push(`${this.shortName(c)} is now hailed as a veteran commander.`); } }
      };
      fate(ac, attWin); fate(dc, !attWin);
      // prestige & stats
      const pl = st.player;
      if (att.owner === pl || defSide === pl) {
        const won = (att.owner === pl) === attWin;
        if (won) { st.stats.battlesWon++; this.player().prestige += 8 + (rep.captured ? 6 : 0); } else { st.stats.battlesLost++; this.player().prestige = Math.max(0, this.player().prestige - 5); this.player().stability = Math.max(0, this.player().stability - 3); }
        const r = this.ruler(); if (ac && ac.id === r.id && attWin) { this.player().prestige += 10; }
      }
      this.cleanup();
      const atkName = this.factionName(att.owner), defName = this.factionName(defSide);
      this.log(`Battle of ${wp.name}: ${attWin ? atkName : defName} victorious over ${attWin ? defName : atkName}.` + (rep.captured ? ` ${wp.name} falls to ${atkName}.` : ''), (att.owner === pl || defSide === pl) ? 'war' : 'info');
      this.emit('battle', rep);
      return rep;
    }
    capture(pid, newOwner, oldOwner) {
      const st = this.state, p = st.provinces[pid];
      p.owner = newOwner; p.conquered = newOwner >= 0 ? 8 : 0; p.unrest = Math.min(100, p.unrest + 25); p.garrison = Math.round(this.garrisonCap(p) * 0.2);
      if (newOwner === st.player) { st.stats.conquered++; const r = this.ruler(); r.conquests = (r.conquests || 0) + 1; }
      if (newOwner >= 0 && newOwner !== st.player && oldOwner === st.player) { this.player().stability = Math.max(0, this.player().stability - 6); }
      const wk = oldOwner >= 0 && newOwner >= 0 ? st.warStart[key(oldOwner, newOwner)] : null;
      if (wk) { if (wk.a === newOwner) wk.gainA++; else wk.gainA--; }
      if (oldOwner >= 0) {
        const of = st.factions[oldOwner];
        if (of.capital === pid) {
          const rest = this.provincesOf(oldOwner);
          if (rest.length) { of.capital = rest.sort((a, b) => b.pop - a.pop)[0].id; of.prestige = Math.max(0, of.prestige - 30); if (oldOwner !== st.player) of.stability = Math.max(0, (of.stability || 50) - 15); }
          if (newOwner === st.player) this.player().prestige += 30;
        }
        if (!this.provincesOf(oldOwner).length) this.eliminate(oldOwner, newOwner);
      }
      this.emit('owners');
    }
    eliminate(fid, by) {
      const st = this.state, f = st.factions[fid];
      f.alive = false;
      st.armies.forEach(a => { if (a.owner === fid) a.size = 0; });
      this.cleanup();
      for (const o of st.factions) this.setTreaty(fid, o.id, null);
      this.log(`${f.name} has fallen and passes into history.`, 'major');
      if (by === st.player) this.player().prestige += 60;
      if (f.isPlayer) st.gameOver = st.gameOver || { type: 'defeat', reason: 'conquered' };
    }

    // ================= decrees =================
    recalcActions() {
      const st = this.state; st.maxActions = 3 + (this.councilStat('chancellor') >= 14 ? 1 : 0) + (this.player().prestige >= 300 ? 1 : 0);
    }
    decrees() {
      return [
        { id: 'festival', name: 'Hold a Grand Festival', desc: 'Feasts and tourneys across the realm. +10 stability, unrest falls for 2 years.', cost: { gold: 90, food: 40 } },
        { id: 'progress', name: 'Royal Progress', desc: 'Tour the realm. +15 prestige; the three most restless provinces calm by 20.', cost: { gold: 60 } },
        { id: 'conscription', name: 'General Conscription', desc: 'Press men into service. +manpower, +8 unrest everywhere.', cost: {} },
        { id: 'grant', name: 'Grant Lands to Nobles', desc: '+15 stability and council loyalty, but a province loses development.', cost: {} },
        { id: 'chronicle', name: 'Commission a Chronicle', desc: 'Scribes record your deeds. +30 prestige.', cost: { gold: 120 } },
        { id: 'pilgrimage', name: 'Fund a Pilgrimage', desc: 'Gain favour with the Church. +stability, chance of piety.', cost: { gold: 70 } },
      ];
    }
    decree(id) {
      const st = this.state, f = this.player();
      if (st.actions < 1) return { ok: false, msg: 'No royal actions left this year' };
      const d = this.decrees().find(x => x.id === id); if (!this.afford(d.cost)) return { ok: false, msg: 'Not enough resources' };
      this.pay(d.cost); st.actions--;
      const own = this.provincesOf(st.player);
      let msg = '';
      switch (id) {
        case 'festival': f.stability = Math.min(100, f.stability + 10); this.addMod('festival', 'Festivities', 2, 'Unrest -10'); own.forEach(p => p.unrest = Math.max(0, p.unrest - 8)); msg = 'The realm rejoices!'; break;
        case 'progress': f.prestige += 15; own.sort((a, b) => b.unrest - a.unrest).slice(0, 3).forEach(p => p.unrest = Math.max(0, p.unrest - 20)); msg = 'The common folk cheer their sovereign.'; break;
        case 'conscription': { const gain = Math.round(own.reduce((s, p) => s + p.pop * 25, 0)); f.res.men += gain; own.forEach(p => p.unrest = Math.min(100, p.unrest + 8)); msg = `${gain} men pressed into service.`; break; }
        case 'grant': f.stability = Math.min(100, f.stability + 15); Object.values(st.council).forEach(id2 => { const c = this.ch(id2); if (c) c.loyalty += 10; }); { const p = R.pick(own.filter(x => x.dev > 1)); if (p) p.dev--; } msg = 'The barons are pleased.'; break;
        case 'chronicle': f.prestige += 30; msg = 'Your deeds are inked for posterity.'; break;
        case 'pilgrimage': f.stability = Math.min(100, f.stability + 6); if (R.chance(0.3) && !this.ruler().traits.includes('pious')) { this.addTrait(this.ruler(), 'pious'); msg = 'The pilgrimage moved your heart: you are now Pious.'; } else msg = 'The clergy bless your name.'; break;
      }
      this.log(`Decree: ${d.name}.`);
      return { ok: true, msg };
    }
    addTrait(c, t) {
      if (c.traits.includes(t)) return false;
      const opp = D.TRAITS[t].opposite; if (opp) c.traits = c.traits.filter(x => x !== opp);
      c.traits.push(t); return true;
    }
    removeTrait(c, t) { c.traits = c.traits.filter(x => x !== t); }

    // ================= diplomacy =================
    diploOptions(fid) {
      const st = this.state, f = st.factions[fid], tr = this.treaty(st.player, fid), rel = this.rel(fid);
      const dip = this.councilStat('chancellor') + this.stat(this.ruler(), 'dip') / 2;
      const ops = [];
      ops.push({ id: 'gift', name: 'Send Envoy with Gifts', desc: `+${12 + Math.round(dip / 2)} relations`, cost: { gold: 60 }, ok: tr !== 'war' });
      ops.push({ id: 'pact', name: 'Propose Non-Aggression Pact', desc: 'Requires relations ≥ 20', ok: !tr && rel + dip / 2 >= 20 });
      ops.push({ id: 'alliance', name: 'Propose Alliance', desc: 'Requires relations ≥ 50. Allies aid you in war.', ok: (tr === 'pact' || !tr) && rel + dip / 2 >= 50 });
      ops.push({ id: 'tribute', name: 'Demand Tribute', desc: 'Requires overwhelming strength', ok: tr !== 'war' && tr !== 'alliance' });
      ops.push({ id: 'war', name: 'Declare War', desc: tr === 'pact' || tr === 'alliance' ? 'Breaking a treaty: −20 stability, −50 prestige' : (this.truce(st.player, fid) ? `Truce in effect (${this.truce(st.player, fid)} yrs): −25 stability` : 'Their allies may join'), ok: tr !== 'war', danger: true });
      ops.push({ id: 'peace', name: 'Offer Peace', desc: 'End the war', ok: tr === 'war' });
      ops.push({ id: 'break', name: 'Dissolve Treaty', desc: '−10 relations', ok: tr === 'pact' || tr === 'alliance' });
      return ops;
    }
    peaceWillingness(fid) {
      const st = this.state; const my = this.strength(st.player) + 1, th = this.strength(fid) + 1;
      const wk = st.warStart[key(st.player, fid)] || { year: st.year, gainA: 0, a: st.player };
      const gain = wk.a === st.player ? wk.gainA : -wk.gainA;
      const dur = st.year - wk.year;
      return Math.round((my / th - 1) * 40 + gain * 12 + dur * 4 + this.rel(fid) / 4 - 10 + this.councilStat('chancellor'));
    }
    diplo(action, fid) {
      const st = this.state, f = st.factions[fid], me = this.player(), name = f.name;
      if (st.actions < 1) return { ok: false, msg: 'No royal actions left this year' };
      const opt = this.diploOptions(fid).find(o => o.id === action);
      if (!opt || !opt.ok) return { ok: false, msg: 'Not possible now' };
      if (opt.cost && !this.afford(opt.cost)) return { ok: false, msg: 'Not enough gold' };
      if (opt.cost) this.pay(opt.cost);
      st.actions--;
      const dip = this.councilStat('chancellor') + this.stat(this.ruler(), 'dip') / 2;
      switch (action) {
        case 'gift': this.addRel(fid, 12 + Math.round(dip / 2)); this.log(`Envoys bearing gifts were received by ${name}.`); return { ok: true, msg: `${name} welcomes your generosity.` };
        case 'pact': {
          if (R.chance(G.clamp(0.5 + (this.rel(fid) + dip - 20) / 60, 0.1, 0.95))) { this.setTreaty(st.player, fid, 'pact'); this.addRel(fid, 5); this.log(`A pact of non-aggression is sealed with ${name}.`, 'diplo'); return { ok: true, msg: `${name} agrees to the pact.` }; }
          this.addRel(fid, -3); return { ok: true, msg: `${name} politely declines.` };
        }
        case 'alliance': {
          const wars = st.factions.filter(o => o.alive && this.atWar(fid, o.id) && this.treaty(st.player, o.id) === 'alliance').length;
          if (!wars && R.chance(G.clamp(0.45 + (this.rel(fid) + dip - 50) / 50, 0.1, 0.95))) { this.setTreaty(st.player, fid, 'alliance'); this.addRel(fid, 10); me.prestige += 10; this.log(`An alliance is forged with ${name}!`, 'diplo'); return { ok: true, msg: `${name} joins you in alliance!` }; }
          this.addRel(fid, -5); return { ok: true, msg: `${name} is not ready for so close a bond.` };
        }
        case 'tribute': {
          const ratio = (this.strength(st.player) + 1) / (this.strength(fid) + 1);
          if (ratio > 1.6 && R.chance(G.clamp(ratio / 3, 0.3, 0.9))) { const g = Math.round(60 + Math.min(200, f.res.gold * 0.4)); f.res.gold -= g; me.res.gold += g; this.addRel(fid, -20); me.prestige += 10; this.log(`${name} paid ${g} gold in tribute.`, 'diplo'); return { ok: true, msg: `${name} grudgingly pays ${g} gold.` }; }
          this.addRel(fid, -30); if (R.chance(0.35) && this.strength(fid) > this.strength(st.player) * 0.8) { this.declareWar(fid, st.player); return { ok: true, msg: `${name} answers your insolence with war!` }; }
          return { ok: true, msg: `${name} refuses and is insulted.` };
        }
        case 'war': this.declareWar(st.player, fid); return { ok: true, msg: `War is declared upon ${name}!` };
        case 'peace': {
          const w = this.peaceWillingness(fid);
          if (w >= 0) { this.makePeace(st.player, fid); return { ok: true, msg: `${name} accepts peace.` }; }
          const demand = Math.min(600, Math.round(-w * 6 + 50));
          return { ok: true, demand, msg: `${name} demands ${demand} gold for peace.` };
        }
        case 'break': this.setTreaty(st.player, fid, null); this.addRel(fid, -10); this.log(`The treaty with ${name} is dissolved.`, 'diplo'); return { ok: true, msg: 'Treaty dissolved.' };
      }
    }
    payForPeace(fid, gold) {
      const me = this.player(); if (me.res.gold < gold) return false;
      me.res.gold -= gold; this.state.factions[fid].res.gold += gold; this.makePeace(this.state.player, fid); me.prestige = Math.max(0, me.prestige - 15); return true;
    }
    declareWar(a, b) {
      const st = this.state, fa = st.factions[a], fb = st.factions[b];
      const tr = this.treaty(a, b);
      if (a === st.player) {
        if (tr === 'pact' || tr === 'alliance') { fa.stability = Math.max(0, fa.stability - 20); fa.prestige = Math.max(0, fa.prestige - 50); st.factions.forEach(o => { if (!o.isPlayer) this.addRel(o.id, -15); }); this.log(`Oathbreaker! ${fa.name} betrays its treaty with ${fb.name}.`, 'war'); }
        if (this.truce(a, b)) fa.stability = Math.max(0, fa.stability - 25);
        this.addRel(b, -50);
      } else if (b === st.player) this.addRel(a, -20);
      else { fa.relations[b] = -60; fb.relations[a] = -60; }
      this.setTreaty(a, b, 'war');
      this.log(`${fa.name} declares war upon ${fb.name}!`, (a === st.player || b === st.player) ? 'war' : 'info');
      // allies of defender join
      for (const o of st.factions) {
        if (!o.alive || o.id === a || o.id === b) continue;
        if (this.treaty(o.id, b) === 'alliance') {
          const r = o.isPlayer ? 100 : (b === st.player ? o.rel : o.relations[b]);
          if (o.isPlayer || r > 20) { this.setTreaty(o.id, a, 'war'); this.log(`${o.name} honours its alliance and joins the war against ${fa.name}.`, 'war'); if (o.isPlayer) this.queue.push({ type: 'notice', title: 'Called to Arms', scene: 'war', text: `Your ally ${fb.name} has been attacked by ${fa.name}. Honour binds you: you are now at war with ${fa.name}.` }); }
          else { this.setTreaty(o.id, b, null); this.log(`${o.name} abandons its alliance with ${fb.name}.`, 'diplo'); }
        }
        if (this.treaty(o.id, a) === 'alliance' && !o.isPlayer && (a === st.player ? o.rel > 40 : o.relations[a] > 40) && this.treaty(o.id, b) !== 'alliance') { this.setTreaty(o.id, b, 'war'); this.log(`${o.name} joins ${fa.name} in its war.`, 'war'); }
      }
      this.emit('owners');
    }
    makePeace(a, b) {
      const st = this.state; this.setTreaty(a, b, null); st.truces[key(a, b)] = 10;
      delete st.warStart[key(a, b)];
      this.log(`Peace is signed between ${st.factions[a].name} and ${st.factions[b].name}.`, (a === st.player || b === st.player) ? 'diplo' : 'info');
      // armies in each other's land go home
      for (const ar of st.armies) {
        const o = st.provinces[ar.prov].owner;
        if ((ar.owner === a && o === b) || (ar.owner === b && o === a)) { const home = st.factions[ar.owner].capital; ar.prov = home; }
      }
      this.cleanup();
    }

    // ================= spymaster =================
    spyOptions(fid) {
      const int = this.councilStat('spymaster');
      return [
        { id: 'discord', name: 'Sow Discord', desc: `Stir unrest in their lands (${G.clamp(40 + int * 3, 5, 90)}%)`, cost: { gold: 40 } },
        { id: 'steal', name: 'Pilfer the Treasury', desc: `Steal gold (${G.clamp(30 + int * 3, 5, 85)}%)`, cost: { gold: 20 } },
        { id: 'assassinate', name: 'Plot Assassination', desc: `Murder their ruler (${G.clamp(10 + int * 2, 5, 55)}%)`, cost: { gold: 120 }, danger: true },
      ];
    }
    spy(action, fid) {
      const st = this.state, f = st.factions[fid], me = this.player();
      if (st.actions < 1) return { ok: false, msg: 'No royal actions left this year' };
      if (!st.council.spymaster || !this.alive(this.ch(st.council.spymaster))) return { ok: false, msg: 'You have no Spymaster' };
      const o = this.spyOptions(fid).find(x => x.id === action);
      if (!this.afford(o.cost)) return { ok: false, msg: 'Not enough gold' };
      this.pay(o.cost); st.actions--;
      const int = this.councilStat('spymaster');
      const discovered = () => R.chance(G.clamp(0.6 - int * 0.03, 0.1, 0.6));
      if (action === 'discord') {
        if (R.chance(G.clamp(0.4 + int * 0.03, 0.05, 0.9))) {
          const p = R.pick(this.provincesOf(fid)); p.unrest = Math.min(100, p.unrest + 40);
          return { ok: true, msg: `Agents spread rumours through ${this.world.provinces[p.id].name}. Unrest swells.` };
        }
        if (discovered()) { this.addRel(fid, -25); return { ok: true, msg: `Your agents were caught! ${f.name} is outraged.` }; }
        return { ok: true, msg: 'The scheme came to nothing.' };
      }
      if (action === 'steal') {
        if (R.chance(G.clamp(0.3 + int * 0.03, 0.05, 0.85))) { const g = Math.round(Math.min(f.res.gold * 0.3, R.range(70, 160))); f.res.gold -= g; me.res.gold += Math.max(0, g); return { ok: true, msg: `Your agents return with ${Math.max(0, g)} gold.` }; }
        if (discovered()) { this.addRel(fid, -25); return { ok: true, msg: `The thieves were hanged, and ${f.name} knows who sent them.` }; }
        return { ok: true, msg: 'The vaults were too well guarded.' };
      }
      if (action === 'assassinate') {
        const target = this.ruler(fid);
        if (R.chance(G.clamp(0.1 + int * 0.02, 0.05, 0.55))) {
          this.kill(target, 'murdered by an unknown hand');
          const disc = discovered();
          if (disc) { this.addRel(fid, -60); st.factions.forEach(x => { if (!x.isPlayer) this.addRel(x.id, -15); }); me.prestige = Math.max(0, me.prestige - 40); }
          return { ok: true, msg: `${this.fullName(target)} is dead.` + (disc ? ' But your hand in it has been discovered!' : ' None suspect you.') };
        }
        if (discovered()) { this.addRel(fid, -60); st.factions.forEach(x => { if (!x.isPlayer) this.addRel(x.id, -15); }); me.prestige = Math.max(0, me.prestige - 40); return { ok: true, msg: 'The assassin was taken alive and confessed everything. Every court in the land condemns you.' }; }
        return { ok: true, msg: 'The assassin lost his nerve and fled.' };
      }
    }

    // ================= dynasty & court actions =================
    designateHeir(cid) {
      const st = this.state, f = this.player(), c = this.ch(cid);
      if (st.actions < 1) return { ok: false, msg: 'No royal actions left this year' };
      if (f.prestige < 60) return { ok: false, msg: 'Requires 60 prestige' };
      const prev = this.heir();
      f.heir = cid; f.prestige -= 60; st.actions--;
      if (prev && prev.id !== cid) { this.addTrait(prev, 'ambitious'); prev.loyalty -= 30; f.stability = Math.max(0, f.stability - 5); }
      this.log(`${this.shortName(c)} is proclaimed heir to the throne.`, 'major');
      return { ok: true };
    }
    setEducation(cid, focus) { this.ch(cid).education = focus; }
    localMatch(cid) {
      const st = this.state, c = this.ch(cid), me = this.player();
      if (st.actions < 1) return { ok: false, msg: 'No royal actions left this year' };
      if (me.res.gold < 50) return { ok: false, msg: 'Requires 50 gold for the dowry' };
      me.res.gold -= 50; st.actions--;
      const sp = this.makeChar({ sex: c.sex === 'M' ? 'F' : 'M', born: st.year - G.clamp(this.age(c) + R.int(-5, 3), 16, 40), fid: st.player });
      this.marry(c, sp); me.stability = Math.min(100, me.stability + 3);
      this.log(`${this.shortName(c)} weds ${sp.name} of House ${sp.dynasty}.`, 'dynasty');
      return { ok: true, spouse: sp };
    }
    foreignCandidates(cid) {
      const st = this.state, c = this.ch(cid), out = [];
      for (const f of st.factions) {
        if (!f.alive || f.isPlayer || this.treaty(st.player, f.id) === 'war') continue;
        const pool = Object.values(st.chars).filter(x => this.alive(x) && x.fid === f.id && x.dynasty === f.dynasty && x.sex !== c.sex && !x.spouse && this.age(x) >= 16 && this.age(x) <= 45 && x.id !== f.ruler);
        if (!pool.length) {
          // generate a kinsman of that house
          const k = this.makeChar({ sex: c.sex === 'M' ? 'F' : 'M', born: st.year - G.clamp(this.age(c) + R.int(-4, 4), 16, 40), dynasty: f.dynasty, fid: f.id });
          pool.push(k);
        }
        pool.slice(0, 2).forEach(x => out.push({ fid: f.id, char: x }));
      }
      return out;
    }
    foreignMatch(cid, spouseId) {
      const st = this.state, c = this.ch(cid), sp = this.ch(spouseId), f = st.factions[sp.fid];
      if (st.actions < 1) return { ok: false, msg: 'No royal actions left this year' };
      if (this.rel(f.id) < -10) return { ok: false, msg: `${f.name} will not consider a match (relations too low)` };
      st.actions--;
      this.marry(c, sp);
      let msg;
      const key2 = this.ruler().id === c.id || this.heir() && this.heir().id === c.id;
      if (c.sex === 'M' || key2) { sp.fid = st.player; this.addRel(f.id, 25); msg = `${sp.name} of House ${sp.dynasty} comes to your court.`; }
      else { c.fid = f.id; this.addRel(f.id, 40); msg = `${c.name} departs to the court of ${f.name}. Her children will belong to House ${f.dynasty}.`; }
      this.player().prestige += 10;
      this.log(`Royal wedding: ${this.shortName(c)} weds ${sp.name} of ${f.name}.`, 'dynasty');
      return { ok: true, msg };
    }
    councilCandidates(role) {
      const st = this.state, out = [];
      for (const c of this.dynastyMembers()) if (c.fid === st.player && this.age(c) >= 16 && c.id !== this.ruler().id && !Object.values(st.council).includes(c.id)) out.push(c);
      const sp = this.ruler().spouse && this.ch(this.ruler().spouse);
      if (sp && this.alive(sp) && !Object.values(st.council).includes(sp.id)) out.push(sp);
      if (!st.candidatePool || st.candidatePool.year !== st.year || !st.candidatePool[role]) {
        st.candidatePool = st.candidatePool && st.candidatePool.year === st.year ? st.candidatePool : { year: st.year };
        st.candidatePool[role] = [0, 1, 2].map(() => this.makeNoble(role).id);
      }
      for (const id of st.candidatePool[role]) { const c = this.ch(id); if (!Object.values(st.council).includes(id)) out.push(c); }
      return out;
    }
    appoint(role, cid) {
      const st = this.state; const prev = this.ch(st.council[role]);
      const vacant = !prev || !this.alive(prev);
      if (!vacant) { if (st.actions < 1) return { ok: false, msg: 'Replacing a councillor takes a royal action' }; st.actions--; if (prev.traits.includes('ambitious') && R.chance(0.3)) { this.player().stability -= 5; this.log(`The dismissed ${prev.name} nurses a grudge.`); } }
      for (const r in st.council) if (st.council[r] === cid) st.council[r] = null;
      st.council[role] = cid;
      const c = this.ch(cid); if (c.fid == null) c.fid = st.player;
      this.recalcActions();
      this.log(`${c.name} appointed ${D.COUNCIL_ROLES[role].name}.`);
      return { ok: true };
    }
    leadArmy(a) {
      const r = this.ruler();
      this.state.armies.forEach(x => { if (x.commander === r.id) x.commander = null; });
      a.commander = r.id;
    }
    kill(c, cause) {
      if (!c || c.died) return;
      c.died = this.state.year; c.cause = cause;
      for (const a of this.state.armies) if (a.commander === c.id) a.commander = null;
      const st = this.state;
      for (const f of st.factions) {
        if (f.ruler === c.id && f.alive) this.succeed(f);
        if (f.heir === c.id) f.heir = null;
      }
      if (c.fid === st.player || c.dynasty === st.dynasty.name) this.log(`${this.shortName(c)} has died, ${cause}.`, 'dynasty');
    }

    epithetFor(c) {
      if (c.epithet) return c.epithet;
      const reign = this.state.year - (c.reignStart || this.state.year);
      const E = D.EPITHETS;
      if ((c.conquests || 0) >= 6) return E.warrior;
      if (reign <= 2) return E.short;
      if (this.age(c) >= 70) return E.old;
      if (this.age(c) < 25) return E.young;
      for (const t of ['tyrant', 'beloved', 'genius', 'cruel', 'just', 'pious', 'builder', 'scholar', 'brave', 'craven', 'generous', 'greedy', 'drunkard']) if (c.traits.includes(t)) return E[t];
      if (reign > 30) return E.great;
      return null;
    }
    succeed(f) {
      const st = this.state, old = this.ch(f.ruler);
      const line = this.lineOfSuccession(f.id);
      if (f.isPlayer) old.epithet = this.epithetFor(old);
      const next = line[0];
      if (!next) {
        if (f.isPlayer) { st.gameOver = { type: 'defeat', reason: 'extinct' }; return; }
        // AI: a new house rises
        const nr = this.makeChar({ sex: 'M', born: st.year - R.int(25, 45), dynasty: R.pick(D.DYNASTY_NAMES), fid: f.id, gen: 1 });
        f.dynasty = nr.dynasty; this.crown(f, nr); f.rel = f.rel * 0.5;
        this.log(`With no heir, House ${nr.dynasty} seizes the throne of ${f.name}.`);
        return;
      }
      this.crown(f, next);
      if (f.isPlayer) {
        const age = this.age(next);
        f.stability = Math.max(0, f.stability - 8);
        if (age < 16) { this.addMod('regency', 'Regency Council', 16 - age, 'A child sits the throne. Unrest +6.'); f.stability = Math.max(0, f.stability - 10); }
        this.queue.push({ type: 'succession', old: old.id, next: next.id });
        // pretender
        const rivals = line.slice(1).filter(c => this.age(c) >= 18 && c.traits.includes('ambitious'));
        if (rivals.length && f.stability < 45 && R.chance(0.6)) this.queue.push({ type: 'event', ev: 'pretender', ctx: { cid: rivals[0].id } });
      } else {
        f.rel = Math.round(f.rel * 0.6);
        this.log(`${this.fullName(old)} of ${f.name} is dead. ${this.fullName(next)} succeeds.`);
      }
    }

    // ================= yearly characters =================
    yearCharacters() {
      const st = this.state, f = this.player();
      for (const c of Object.values(st.chars)) {
        if (c.died) continue;
        const a = this.age(c);
        const relevant = c.fid != null || Object.values(st.council).includes(c.id);
        if (!relevant) continue;
        // death
        let p = a < 1 ? 0.04 : a < 16 ? 0.008 : 0.005 + Math.max(0, a - 42) ** 2 * 0.0005;
        if (c.traits.includes('ill')) p += 0.1;
        if (c.traits.includes('wounded')) p += 0.02;
        if (this.hasMod('plague') && c.fid === st.player) p += 0.04;
        p *= 1.4 - c.health * 0.07 - (c.traits.includes('strong') ? 0.2 : 0);
        if (R.chance(p)) {
          const causes = a < 5 ? ['of a childhood fever'] : a > 60 ? ['peacefully in their sleep', 'of old age', 'of a failing heart'] : c.traits.includes('ill') ? ['of a wasting sickness'] : ['of a sudden fever', 'in a hunting accident', 'of a bloody flux', 'after a fall from a horse'];
          this.kill(c, R.pick(causes)); continue;
        }
        // illness
        if (!c.traits.includes('ill') && R.chance(0.03 + (this.hasMod('plague') ? 0.08 : 0))) { c.traits.push('ill'); if (c.id === f.ruler) this.queue.push({ type: 'notice', title: 'The Sovereign Falls Ill', scene: 'plague', text: `${this.fullName(c)} has been struck down by sickness. The physicians bleed and pray.` }); }
        else if (c.traits.includes('ill') && R.chance(0.45)) this.removeTrait(c, 'ill');
        // births
        if (c.sex === 'F' && c.spouse && a >= 16 && a <= 44) {
          const h = this.ch(c.spouse);
          if (h && this.alive(h) && (c.fid === st.player || h.fid === st.player)) {
            const kids = c.children.length;
            const chance = (a < 35 ? 0.38 : 0.18) * (kids > 5 ? 0.4 : 1) * (c.traits.includes('ill') ? 0.5 : 1);
            if (R.chance(chance)) {
              const child = this.makeChild(h, c, st.year, st.factions[c.fid != null ? c.fid : h.fid]);
              child.fid = st.player;
              if (h.dynasty === st.dynasty.name || c.dynasty === st.dynasty.name) {
                this.log(`A ${child.sex === 'M' ? 'son' : 'daughter'}, ${child.name}, is born to ${h.name} and ${c.name}.`, 'dynasty');
                if (R.chance(0.08)) { this.kill(c, 'in childbirth'); }
                if (h.id === f.ruler || c.id === f.ruler) this.queue.push({ type: 'notice', title: 'A Royal Birth', scene: 'castle', text: `Bells ring across ${f.name}! A ${child.sex === 'M' ? 'prince' : 'princess'}, ${child.name}, is born to the royal family.`, portrait: child.id });
              }
            }
          }
        }
        // unmarried adults of the house may find a match on their own
        if (c.dynasty === st.dynasty.name && c.gen > 0 && c.fid === st.player && !c.spouse && a >= 18 && a <= 40 && R.chance(0.15)) {
          const sp = this.makeChar({ sex: c.sex === 'M' ? 'F' : 'M', born: st.year - G.clamp(a + R.int(-6, 2), 16, 40), fid: st.player });
          this.marry(c, sp);
          this.log(`${c.name} weds ${sp.name} of House ${sp.dynasty}, a match of the heart.`, 'dynasty');
        }
        // AI ruler births (abstracted, rare)
        // education & coming of age
        if (c.dynasty === st.dynasty.name && c.fid === st.player && a === 16 && !c.educated) {
          c.educated = true;
          const foc = c.education || R.pick(['dip', 'mar', 'stw', 'int']);
          const tutor = foc === 'mar' ? this.councilStat('marshal') : foc === 'stw' ? this.councilStat('steward') : foc === 'int' ? this.councilStat('spymaster') : this.councilStat('chancellor');
          c.stats[foc] += 2 + Math.round(tutor / 4);
          const tr = { mar: ['brave', 'strong', 'warrior'], stw: ['builder', 'scholar', 'greedy'], int: ['schemer', 'paranoid', 'cynical'], dip: ['charismatic', 'generous', 'just'] }[foc];
          if (R.chance(0.6)) this.addTrait(c, R.pick(tr));
          this.queue.push({ type: 'notice', title: 'Coming of Age', scene: 'court', portrait: c.id, text: `${c.name} has come of age, schooled in ${D.EDUCATION[foc].name}. The court whispers that they are ${c.traits.map(t => D.TRAITS[t].name.toLowerCase()).join(', ') || 'unremarkable'}.` });
        }
      }
      // AI families: keep heirs available
      for (const fa of st.factions) {
        if (!fa.alive || fa.isPlayer) continue;
        const r = this.ch(fa.ruler);
        const kids = r.children.map(id => this.ch(id)).filter(k => this.alive(k));
        if (kids.length < 3 && this.age(r) < 55 && R.chance(0.25)) {
          const sp = r.spouse ? this.ch(r.spouse) : null;
          if (sp && this.alive(sp)) { const k = r.sex === 'M' ? this.makeChild(r, sp, st.year, fa) : this.makeChild(sp, r, st.year, fa); k.dynasty = r.dynasty; k.gen = 1; }
          else if (!sp || !this.alive(sp)) { const nsp = this.makeChar({ sex: r.sex === 'M' ? 'F' : 'M', born: st.year - this.age(r) + R.int(-5, 5), fid: fa.id }); this.marry(r, nsp); }
        }
      }
      // council vacancies
      for (const role of Object.keys(D.COUNCIL_ROLES)) {
        const c = this.ch(st.council[role]);
        if (!c || !this.alive(c)) { st.council[role] = null; if (!this.queue.some(q => q.type === 'vacancy' && q.role === role)) this.queue.push({ type: 'vacancy', role }); }
      }
      this.recalcActions();
    }

    // ================= turn =================
    endTurn() {
      const st = this.state, f = this.player();
      this.queue = [];
      // 1. economy
      const inc = this.realmIncome();
      f.res.gold += inc.netGold; f.res.food += inc.netFood; f.res.wood += inc.wood; f.res.stone += inc.stone;
      f.res.men = Math.min(Math.round(inc.maxMen), f.res.men + inc.men);
      const foodCap = 400 + this.provincesOf(st.player).reduce((s, p) => s + p.buildings.farm * 80, 0);
      if (f.res.food > foodCap) f.res.food = foodCap;
      if (f.res.food < 0) {
        f.res.food = 0; this.addMod('famine', 'Famine', 1, 'Starvation stalks the land.');
        this.provincesOf(st.player).forEach(p => p.pop = Math.max(1, p.pop * 0.95));
        st.armies.forEach(a => { if (a.owner === st.player) a.size = Math.round(a.size * 0.9); });
        this.log('Famine! The granaries are empty and the people starve.', 'bad');
      }
      if (f.res.gold < 0) {
        f.stability = Math.max(0, f.stability - 8); st.armies.forEach(a => { if (a.owner === st.player) a.size = Math.round(a.size * 0.85); });
        this.log('The treasury is empty. Unpaid soldiers desert and creditors howl.', 'bad'); f.res.gold = 0;
      }
      // provinces
      for (const p of this.provincesOf(st.player)) {
        const growth = 0.012 + (f.res.food > 100 ? 0.008 : 0) - p.unrest / 2000 - (this.hasMod('plague') ? 0.03 : 0);
        const cap = p.popCap * (1 + p.buildings.farm * 0.12 + p.buildings.market * 0.08);
        p.pop = G.clamp(p.pop * (1 + growth), 0.5, cap);
        const tgt = this.unrestTarget(p);
        p.unrest = G.clamp(p.unrest + (tgt - p.unrest) * 0.35, 0, 100);
        if (p.conquered > 0) p.conquered--;
        p.garrison = Math.min(this.garrisonCap(p), p.garrison + 60 + p.buildings.walls * 40);
        if (p.unrest < 30 && p.dev < 4 && R.chance(0.04)) p.dev++;
        p.builtThisTurn = false;
        if (p.unrest > 72 && R.chance((p.unrest - 65) / 80)) {
          const size = Math.round(p.pop * 45 + R.int(50, 250));
          this.addArmy(-1, p.id, size, null);
          this.log(`Revolt in ${this.world.provinces[p.id].name}! ${size} rebels take up arms.`, 'bad');
          this.queue.push({ type: 'notice', title: 'Peasant Revolt', scene: 'fire', text: `The people of ${this.world.provinces[p.id].name} have risen in revolt! ${size} rebels have seized pitchforks and torches. Crush them before the uprising spreads.`, pid: p.id });
          p.unrest = 50;
        }
      }
      // stability drift
      let stTarget = 50 + Math.round(this.stat(this.ruler(), 'dip') / 2) + (this.ruler().traits.includes('beloved') ? 10 : 0) - (this.hasMod('regency') ? 10 : 0);
      const wars = st.factions.filter(o => o.alive && this.atWar(st.player, o.id)).length;
      stTarget -= wars * 4;
      f.stability = G.clamp(f.stability + Math.sign(stTarget - f.stability) * Math.min(3, Math.abs(stTarget - f.stability)), 0, 100);
      f.prestige += Math.round(this.provincesOf(st.player).length * 0.5 + st.cathedral * 2);
      // 2. AI
      this.runAI();
      // 3. rebels & neutrals
      this.runRebels();
      // 4. characters
      this.yearCharacters();
      // 5. ticks
      for (const k in st.truces) { st.truces[k]--; if (st.truces[k] <= 0) delete st.truces[k]; }
      st.modifiers.forEach(m => m.turns--); st.modifiers = st.modifiers.filter(m => m.turns > 0);
      if (st.cathedralCooldown > 0) st.cathedralCooldown--;
      // golden age tracker
      if (f.stability >= 75 && f.res.gold >= 1500 && this.provincesOf(st.player).reduce((s, p) => s + p.dev, 0) >= 40) st.stats.goldenYears++; else st.stats.goldenYears = 0;
      // stability collapse
      if (f.stability <= 0) { st.flags.collapse = (st.flags.collapse || 0) + 1; if (st.flags.collapse >= 2) this.queue.push({ type: 'event', ev: 'coup', ctx: {} }); } else st.flags.collapse = 0;
      // 6. random events
      if (G.Events) G.Events.roll(this);
      // 7. advance
      st.year++; st.turn++;
      this.recalcActions();
      st.actions = st.maxActions;
      st.armies.forEach(a => { a.moved = false; a.mp = 2; });
      // 8. victory
      this.checkEnd();
      this.emit('owners');
      return this.queue;
    }

    victoryProgress() {
      const st = this.state, f = this.player();
      const total = st.provinces.length, mine = this.provincesOf(st.player).length;
      const living = st.factions.filter(o => o.alive && !o.isPlayer);
      const allies = living.filter(o => this.treaty(st.player, o.id) === 'alliance').length;
      const r = this.ruler();
      const dev = this.provincesOf(st.player).reduce((s, p) => s + p.dev, 0);
      return [
        { id: 'conquest', name: 'Conquest', desc: 'Rule three quarters of all lands.', cur: mine, max: Math.ceil(total * 0.75), done: mine >= Math.ceil(total * 0.75), detail: `${mine} / ${Math.ceil(total * 0.75)} provinces` },
        { id: 'accord', name: 'High King by Accord', desc: 'Be allied with every surviving realm (at least two) and hold 400 prestige.', cur: allies + Math.min(1, f.prestige / 400), max: living.length + 1, done: living.length >= 2 && allies === living.length && f.prestige >= 400, detail: `${allies} / ${living.length} allies · ${Math.round(f.prestige)} / 400 prestige` },
        { id: 'dynasty', name: 'Ancient Bloodline', desc: "Crown a fourth-generation descendant of your dynasty's founder.", cur: r.gen || 1, max: 4, done: (r.gen || 1) >= 4 && r.dynasty === st.dynasty.name, detail: `Generation ${r.gen || 1} of 4 on the throne` },
        { id: 'golden', name: 'Golden Age', desc: 'Keep stability ≥ 75, treasury ≥ 1500 gold and total development ≥ 40 for 5 consecutive years.', cur: st.stats.goldenYears, max: 5, done: st.stats.goldenYears >= 5, detail: `${st.stats.goldenYears} / 5 years · dev ${dev}/40` },
        { id: 'cathedral', name: 'Eternal Legacy', desc: 'Raise the Great Cathedral in all five stages.', cur: st.cathedral, max: 5, done: st.cathedral >= 5, detail: `${st.cathedral} / 5 stages` },
      ];
    }
    checkEnd() {
      const st = this.state;
      if (st.gameOver && st.gameOver.type === 'defeat') { this.queue.push({ type: 'defeat', reason: st.gameOver.reason }); return; }
      if (!this.provincesOf(st.player).length) { st.gameOver = { type: 'defeat', reason: 'conquered' }; this.queue.push({ type: 'defeat', reason: 'conquered' }); return; }
      for (const v of this.victoryProgress()) if (v.done && !st.victoryShown[v.id]) { st.victoryShown[v.id] = true; this.queue.push({ type: 'victory', kind: v.id, name: v.name }); }
    }
    score() {
      const st = this.state, f = this.player();
      return Math.round(this.provincesOf(st.player).length * 40 + f.prestige + st.stats.battlesWon * 10 + st.dynasty.rulers.length * 50 + st.cathedral * 80 + f.res.gold / 10 + (this.ruler().gen || 1) * 100);
    }

    // ================= persistence =================
    serialize() { return JSON.stringify(this.state, (k, v) => (k[0] === '_' ? undefined : v)); }
    save(slot = 'main') { try { localStorage.setItem('kingdom_save_' + slot, this.serialize()); localStorage.setItem('kingdom_save_meta_' + slot, JSON.stringify({ year: this.state.year, name: this.player().name, ruler: this.fullName(this.ruler()), when: Date.now() })); return true; } catch (e) { return false; } }
    static saveMeta(slot = 'main') { try { return JSON.parse(localStorage.getItem('kingdom_save_meta_' + slot)); } catch (e) { return null; } }
    load(slot = 'main') {
      let raw = null; try { raw = localStorage.getItem('kingdom_save_' + slot); } catch (e) { return false; } if (!raw) return false;
      this.state = JSON.parse(raw);
      this.world = G.generateWorld(this.state.seed);
      return true;
    }
  }
  G.Game = Game; G.Events = G.Events;
  G.pairKey = key;
})(window);
