// Rival kingdom AI, rebels and free lords.
(function (G) {
  const D = G.D, R = G.R;
  const P = G.Game.prototype;

  P.runAI = function () {
    const st = this.state, diff = D.DIFFICULTY[st.difficulty];
    for (const f of st.factions) {
      if (!f.alive || f.isPlayer) continue;
      const inc = this.realmIncome(f.id);
      f.res.gold += (inc.gold - inc.armyGold) * diff.aiMul;
      f.res.men = Math.min(inc.maxMen, f.res.men + inc.men);
      f.stability = G.clamp((f.stability || 50) + R.int(-2, 3), 10, 90);
      const own = this.provincesOf(f.id);
      // province upkeep
      for (const p of own) {
        p.pop = Math.min(p.popCap, p.pop * 1.012);
        if (p.conquered > 0) p.conquered--;
        p.unrest = G.clamp(p.unrest + ((10 + p.conquered * 3) - p.unrest) * 0.25, 0, 100);
        p.garrison = Math.min(this.garrisonCap(p), p.garrison + 60 + p.buildings.walls * 40);
        if (p.unrest > 80 && R.chance(0.25)) {
          this.addArmy(-1, p.id, Math.round(p.pop * 40 + 150), null);
          p.unrest = 45; this.log(`Rebellion flares in ${this.world.provinces[p.id].name} against ${f.name}.`);
        }
      }
      // build
      if (f.res.gold > 260 && own.length) {
        const p = R.pick(own); const opts = ['farm', 'market', 'walls', 'barracks', 'church'].filter(b => p.buildings[b] < 3);
        if (opts.length) { const b = R.pick(opts); p.buildings[b]++; f.res.gold -= 120; if (b === 'market') p.dev++; }
      }
      // diplomacy decisions
      this.aiDiplomacy(f);
      // recruit
      const atWar = st.factions.some(o => o.alive && this.atWar(f.id, o.id));
      const armySize = st.armies.filter(a => a.owner === f.id).reduce((s, a) => s + a.size, 0);
      const desired = (300 + own.length * (atWar ? 330 : 200)) * diff.aiMul;
      if (armySize < desired && f.res.gold > 60 && f.res.men > 200) {
        const n = Math.min(Math.round((desired - armySize) / 100) * 100, Math.floor(f.res.gold / 28) * 100, Math.floor(f.res.men / 100) * 100, 800);
        if (n >= 100) {
          // recruit at a border province
          const border = own.filter(p => this.world.provinces[p.id].neighbors.some(nb => this.state.provinces[nb].owner !== f.id));
          const at = (border.length ? R.pick(border) : own.find(p => p.id === f.capital) || own[0]);
          if (at) {
            f.res.gold -= n / 100 * 28; f.res.men -= n;
            const ex = st.armies.find(a => a.owner === f.id && a.prov === at.id);
            if (ex) ex.size += n; else this.addArmy(f.id, at.id, n, null);
          }
        }
      }
      // armies act
      for (const a of st.armies.filter(x => x.owner === f.id && x.size > 0)) this.aiArmy(a, f);
    }
    // relation drift with player
    for (const f of st.factions) {
      if (!f.alive || f.isPlayer) continue;
      const borders = this.neighborsOf(f.id).includes(st.player);
      const myStr = this.strength(st.player), thStr = this.strength(f.id);
      let drift = 0;
      if (borders) drift -= 2;
      if (this.provincesOf(st.player).length > this.provincesOf(f.id).length * 1.5) drift -= 1.5;
      if (borders && myStr > thStr * 1.8) drift -= 2;
      const tr = this.treaty(st.player, f.id);
      if (tr === 'alliance') drift += 3; if (tr === 'pact') drift += 1.5;
      // shared enemies
      for (const o of st.factions) if (o.alive && o.id !== f.id && !o.isPlayer && this.atWar(f.id, o.id) && this.atWar(st.player, o.id)) drift += 4;
      drift += this.councilStat('chancellor') * 0.1;
      if (f.personality === 'diplomatic') drift += 1; if (f.personality === 'aggressive') drift -= 1;
      this.addRel(f.id, drift);
      // AI-AI relations drift
      for (const o of st.factions) if (o.alive && !o.isPlayer && o.id !== f.id) f.relations[o.id] = G.clamp((f.relations[o.id] || 0) + R.int(-4, 4) + (this.atWar(f.id, o.id) ? 0 : 0.5), -100, 100);
    }
  };

  P.aiDiplomacy = function (f) {
    const st = this.state, pl = st.player;
    const myStr = this.strength(f.id);
    const aggr = { aggressive: 1.5, opportunist: 1.2, cautious: 0.6, diplomatic: 0.5 }[f.personality] || 1;
    const curWars = st.factions.filter(o => o.alive && this.atWar(f.id, o.id));
    // peace
    for (const o of curWars) {
      const w = st.warStart[G.pairKey(f.id, o.id)] || { year: st.year };
      const dur = st.year - w.year;
      const ratio = (myStr + 1) / (this.strength(o.id) + 1);
      if (o.isPlayer) {
        if ((ratio < 0.6 || dur >= 6) && R.chance(0.35) && !this.queue.some(q => q.type === 'peaceOffer' && q.fid === f.id)) {
          const pay = ratio < 0.5 ? Math.round(Math.min(f.res.gold * 0.5, 80 + R.int(0, 120))) : 0;
          this.queue.push({ type: 'peaceOffer', fid: f.id, pay });
        }
      } else if (dur >= 4 && R.chance(0.25 + dur * 0.04)) this.makePeace(f.id, o.id);
    }
    if (curWars.length >= 2) return;
    // war declarations
    const nbs = this.neighborsOf(f.id).filter(o => o >= 0);
    for (const o of nbs) {
      if (this.treaty(f.id, o) || this.truce(f.id, o)) continue;
      const of = st.factions[o]; if (!of.alive) continue;
      const rel = of.isPlayer ? f.rel : (f.relations[o] || 0);
      const ratio = (myStr + 1) / (this.strength(o) + 1);
      let p = 0;
      if (rel < -20 && ratio > 1.1) p = 0.15 * aggr * (1 + (-rel - 20) / 60);
      else if (rel < 15 && ratio > 1.4) p = 0.06 * aggr;
      if (ratio > 2 && rel < 25) p += 0.05 * aggr;
      // opportunism: strike a rival already embroiled in another war
      if (st.factions.some(x => x.alive && x.id !== f.id && this.atWar(o, x.id))) p *= 1.6;
      if (of.isPlayer) p *= (st.turn < ({ squire: 15, lord: 8, king: 4 }[st.difficulty] || 8) ? 0 : 1) * D.DIFFICULTY[st.difficulty].eventBad;
      if (R.chance(p)) {
        this.declareWar(f.id, o);
        if (of.isPlayer) this.queue.push({ type: 'notice', title: 'War Declared!', scene: 'war', text: `${f.name} has declared war upon you! ${this.fullName(this.ruler(f.id))} accuses you of ${R.pick(['harbouring bandits on the border', 'insulting their ancestors', 'claiming lands that are rightfully theirs', 'heresy and ungodliness'])}. Muster your armies!`, shield: f.id });
        return;
      }
    }
    // AI-AI pacts & alliances occasionally
    for (const o of nbs) {
      if (o === pl) {
        // AI may offer the player a pact or alliance when friendly
        if (!this.treaty(f.id, pl) && f.rel > 45 && R.chance(0.08) && !this.queue.some(q => q.type === 'event')) this.queue.push({ type: 'event', ev: 'pactOffer', ctx: { fid: f.id } });
        continue;
      }
      if (!this.treaty(f.id, o) && (f.relations[o] || 0) > 40 && R.chance(0.1)) this.setTreaty(f.id, o, 'pact');
    }
  };

  // BFS step toward a goal province through passable territory
  P.stepToward = function (a, goalSet) {
    const st = this.state, w = this.world;
    const passable = pid => { const o = st.provinces[pid].owner; return o === a.owner || this.treaty(a.owner, o) === 'alliance'; };
    const prev = new Map([[a.prov, -1]]); let q = [a.prov];
    while (q.length) {
      const nq = [];
      for (const c of q) {
        for (const nb of w.provinces[c].neighbors) {
          if (prev.has(nb)) continue; prev.set(nb, c);
          if (goalSet.has(nb)) { let cur = nb; while (prev.get(cur) !== a.prov && prev.get(cur) !== -1) cur = prev.get(cur); return cur; }
          if (passable(nb)) nq.push(nb);
        }
      }
      q = nq;
    }
    return null;
  };

  P.estimateDefense = function (owner, pid) {
    const st = this.state, p = st.provinces[pid], t = D.TERRAIN[this.world.provinces[pid].terrain];
    const armies = st.armies.filter(x => x.prov === pid && x.size > 0 && this.hostile(owner, x.owner)).reduce((s, x) => s + x.size * (1 + x.xp * 0.12), 0);
    return (armies * 1.2 + (this.hostile(owner, p.owner) ? p.garrison * 1.1 : 0)) * t.defense * (1 + p.buildings.walls * 0.3);
  };

  P.aiArmy = function (a, f) {
    const st = this.state, w = this.world;
    const enemies = st.factions.filter(o => o.alive && this.atWar(f.id, o.id)).map(o => o.id);
    const nbs = w.provinces[a.prov].neighbors;
    const power = a.size * (1 + a.xp * 0.12) * 1.15;
    // attack options
    const targets = nbs.filter(n => {
      const o = st.provinces[n].owner;
      return (o === -1 && st.turn > 1) || enemies.includes(o) || st.armies.some(x => x.prov === n && x.size > 0 && (x.owner === -1 || enemies.includes(x.owner)));
    }).filter(n => !(st.provinces[n].owner >= 0 && !enemies.includes(st.provinces[n].owner) && st.provinces[n].owner !== -1));
    let best = null, bestScore = 0;
    for (const n of targets) {
      const def = this.estimateDefense(f.id, n);
      const ratio = power / (def + 1);
      if (ratio < 1.15) continue;
      const o = st.provinces[n].owner;
      let score = ratio + (o === st.player ? 0.6 : 0) + (this.isCapital(n) ? 1 : 0) + st.provinces[n].dev * 0.1;
      if (o === -1 && enemies.length) score -= 0.5;
      if (score > bestScore) { bestScore = score; best = n; }
    }
    if (best != null) {
      const from = a.prov;
      const rep = this.battle(a, best);
      if (rep.attacker === st.player || rep.defender === st.player) this.queue.push({ type: 'battle', report: rep, from });
      else this.emit('aiBattle', rep);
      return;
    }
    // reinforce threatened own provinces or march toward enemies
    if (enemies.length) {
      const goals = new Set(st.provinces.filter(p => enemies.includes(p.owner)).map(p => p.id));
      const step = this.stepToward(a, goals);
      if (step != null && !goals.has(step)) { const from = a.prov; a.prov = step; this.emit('aiMove', a, from); return; }
    }
    // wander toward neutral land to expand
    if (R.chance(0.5)) {
      const goals = new Set(st.provinces.filter(p => p.owner === -1).map(p => p.id));
      const step = this.stepToward(a, goals);
      if (step != null && !goals.has(step)) { const from = a.prov; a.prov = step; this.emit('aiMove', a, from); }
    }
    // merge stacks in same province
    const same = st.armies.find(x => x !== a && x.owner === a.owner && x.prov === a.prov && x.size > 0);
    if (same) { same.size += a.size; a.size = 0; this.cleanup(); }
  };

  P.runRebels = function () {
    const st = this.state;
    for (const a of st.armies.filter(x => x.owner === -1 && x.size > 0)) {
      const p = st.provinces[a.prov];
      if (p.owner !== -1) {
        // besiege the province they rose in
        const rep = this.battle(a, a.prov);
        if (rep.defender === st.player || p.owner === st.player || rep.captured && rep.defender === st.player) this.queue.push({ type: 'battle', report: rep, from: a.prov });
        if (rep.captured) {
          p.unrest = 30;
          if (rep.defender === st.player) this.log(`Rebels have torn ${this.world.provinces[p.id].name} from your realm!`, 'bad');
        }
      } else {
        // rebels in free land: disperse slowly or march on a restless neighbour
        a.size = Math.round(a.size * 0.85);
        const nbs = this.world.provinces[a.prov].neighbors.filter(n => st.provinces[n].owner >= 0 && st.provinces[n].unrest > 50);
        if (nbs.length && R.chance(0.5)) { const n = R.pick(nbs); const rep = this.battle(a, n); if (rep.defender === st.player) this.queue.push({ type: 'battle', report: rep, from: a.prov }); }
        if (a.size < 80) a.size = 0;
      }
    }
    // free lords regrow garrisons
    for (const p of st.provinces) if (p.owner === -1) p.garrison = Math.min(this.garrisonCap(p) * 0.8, p.garrison + 50);
    this.cleanup();
  };
})(window);
