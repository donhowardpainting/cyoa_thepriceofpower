// Interface: panels, tabs, modals, tooltips, battle scenes.
(function (G) {
  const D = G.D, A = G.Art;
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = n => { n = Math.round(n); return Math.abs(n) >= 10000 ? (n / 1000).toFixed(1) + 'k' : String(n); };
  const GOOD = ['brave', 'just', 'pious', 'content', 'generous', 'scholar', 'genius', 'strong', 'charismatic', 'warrior', 'builder', 'beloved'];
  const BAD = ['craven', 'cruel', 'slow', 'drunkard', 'wounded', 'ill', 'tyrant', 'paranoid'];

  const UI = {
    tab: 'realm', selected: null, army: null, busy: false,

    init(game, map) {
      this.g = game; this.map = map;
      document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { this.tab = b.dataset.tab; document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('active', x === b)); this.renderTab(); });
      $('#btn-panel-left').onclick = () => { $('#left-panel').classList.toggle('open'); $('#right-panel').classList.remove('open'); };
      $('#btn-panel-right').onclick = () => { $('#right-panel').classList.toggle('open'); $('#left-panel').classList.remove('open'); };
      $('#zoom-in').onclick = () => map.zoomAt(map.vw / 2, map.vh / 2, 1.3);
      $('#zoom-out').onclick = () => map.zoomAt(map.vw / 2, map.vh / 2, 1 / 1.3);
      $('#zoom-fit').onclick = () => { map.camTarget = null; map.fit(); };
      $('#zoom-home').onclick = () => map.focusOn(game.player().capital);
      // delegated clicks for dynamic panels
      document.body.addEventListener('click', e => this.onAction(e));
      document.body.addEventListener('change', e => this.onChange(e));
      // hover tips on [data-tip]
      document.body.addEventListener('mouseover', e => { const t = e.target.closest('[data-tip]'); if (t) this.showTip(t.dataset.tip, e.clientX, e.clientY); });
      document.body.addEventListener('mousemove', e => { const t = e.target.closest('[data-tip]'); if (t) this.moveTip(e.clientX, e.clientY); });
      document.body.addEventListener('mouseout', e => { if (e.target.closest('[data-tip]')) this.hideTip(); });
    },

    // ---------- helpers ----------
    portrait(c, cls = '', extra = '') {
      if (!c) return `<div class="portrait-frame ${cls}"></div>`;
      const g = this.g, f = g.player();
      let role = null;
      for (const fa of g.state.factions) if (fa.ruler === c.id && !c.died) role = 'ruler';
      if (!role && g.heir() && g.heir().id === c.id) role = 'heir';
      if (!role && !c.died) for (const fa of g.state.factions) { const r = g.ch(fa.ruler); if (r && r.spouse === c.id) role = 'consort'; }
      const col = c.fid != null && c.fid >= 0 ? g.state.factions[c.fid].color : '#5a4a3a';
      return `<div class="portrait-frame ${cls} ${c.died ? 'dead' : ''}" data-char="${c.id}" ${extra}>${A.portrait(c, { color: col, role, age: g.age(c), dead: !!c.died })}</div>`;
    },
    traitHTML(c) {
      return `<div class="traits">${c.traits.map(t => { const T = D.TRAITS[t]; if (!T) return ''; const mods = ['dip', 'mar', 'stw', 'int'].filter(s => T[s] || T.all).map(s => `${s.toUpperCase()} ${((T[s] || 0) + (T.all || 0)) > 0 ? '+' : ''}${(T[s] || 0) + (T.all || 0)}`).join(', '); return `<span class="trait ${GOOD.includes(t) ? 'good' : BAD.includes(t) ? 'bad' : ''}" data-tip="<b>${T.name}</b><br>${T.desc}${mods ? '<br><span class=muted>' + mods + '</span>' : ''}">${T.name}</span>`; }).join('')}</div>`;
    },
    statsHTML(c) {
      const g = this.g;
      return `<div class="stats">${[['dip', 'Dipl'], ['mar', 'Mart'], ['stw', 'Stew'], ['int', 'Intr']].map(([k, n]) => `<div class="stat" data-tip="${{ dip: 'Diplomacy', mar: 'Martial', stw: 'Stewardship', int: 'Intrigue' }[k]}"><small>${n}</small>${g.stat(c, k)}</div>`).join('')}</div>`;
    },
    cost(c) { const map = { gold: 'coin', food: 'wheat', wood: 'log', stone: 'stone', men: 'sword' }; return `<span class="cost">${Object.keys(c).map(k => `${A.icon(map[k], 13)}${c[k]}`).join(' ')}</span>`; },
    bar(v, max, color, label, right) { return `<div><div class="bar-label"><span>${label}</span><span>${right != null ? right : Math.round(v)}</span></div><div class="bar"><i style="width:${G.clamp(v / max * 100, 0, 100)}%;background:${color}"></i></div></div>`; },
    shield(fid, size = 28) { const g = this.g; if (fid < 0) return A.shield(D.NEUTRAL_COLOR, 'fess', size, null); const f = g.state.factions[fid]; return A.shield(f.color, f.banner, size, f.charge); },
    toast(msg, bad) { const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg; $('#toast-root').appendChild(t); setTimeout(() => t.remove(), 3300); },
    hint(msg) { const h = $('#map-hint'); if (msg) { h.textContent = msg; h.classList.add('show'); } else h.classList.remove('show'); },
    showTip(html, x, y) { const t = $('#map-tooltip'); t.innerHTML = html; t.hidden = false; this.moveTip(x, y); },
    moveTip(x, y) { const t = $('#map-tooltip'); const w = t.offsetWidth, h = t.offsetHeight; t.style.left = Math.min(window.innerWidth - w - 8, x + 14) + 'px'; t.style.top = Math.min(window.innerHeight - h - 8, y + 14) + 'px'; },
    hideTip() { $('#map-tooltip').hidden = true; },

    refresh() { if (!this.g.state) return; this.renderTop(); this.renderRuler(); this.renderTab(); this.renderDetail(); },

    // ---------- top bar ----------
    renderTop() {
      const g = this.g, st = g.state, f = g.player(), inc = g.realmIncome();
      $('#tb-shield').innerHTML = this.shield(st.player, 30);
      $('#tb-name').textContent = f.name;
      $('#tb-year').textContent = `Anno Domini ${st.year} · Year ${st.turn + 1} of the reign of House ${st.dynasty.name}`;
      const d = v => `<span class="delta ${v >= 0 ? 'pos' : 'neg'}">${v >= 0 ? '+' : ''}${fmt(v)}</span>`;
      const items = [
        ['coin', fmt(f.res.gold), d(inc.netGold), `<b>Gold</b><br>Income ${fmt(inc.gold)} · Army upkeep −${fmt(inc.armyGold)}`],
        ['wheat', fmt(f.res.food), d(inc.netFood), `<b>Food</b><br>Harvest ${fmt(inc.food)} · People eat ${fmt(inc.foodUse)} · Army eats ${fmt(inc.armyFood)}<br><span class=muted>If stores run dry, famine strikes.</span>`],
        ['log', fmt(f.res.wood), d(inc.wood), '<b>Timber</b><br>For buildings and repairs.'],
        ['stone', fmt(f.res.stone), d(inc.stone), '<b>Stone</b><br>For walls, chapels and the Great Cathedral.'],
        ['sword', fmt(f.res.men), `<span class="delta">/${fmt(inc.maxMen)}</span>`, '<b>Manpower</b><br>Men available to be levied into armies.'],
        ['crown', fmt(f.prestige), '', '<b>Prestige</b><br>Renown of your house. Needed to designate heirs; 300+ grants an extra royal action.'],
        ['scale', Math.round(f.stability), '', `<b>Stability</b><br>The realm's order. Low stability breeds unrest, plots and revolt. At 0 for two years, the barons rise.`],
      ];
      $('#tb-res').innerHTML = items.map(([i, v, dl, tip]) => `<div class="res" data-tip="${tip}">${A.icon(i, 16)}<span>${v}</span>${dl}</div>`).join('');
      $('#tb-actions').innerHTML = Array.from({ length: st.maxActions }, (_, i) => `<span class="icon ${i < st.actions ? '' : 'spent'}">${A.icon('action', 18)}</span>`).join('');
      $('#btn-end').classList.toggle('pulse', st.actions === 0);
    },

    // ---------- ruler card ----------
    renderRuler() {
      const g = this.g, r = g.ruler(), f = g.player(), h = g.heir();
      const reign = g.state.year - (r.reignStart || g.state.year);
      $('#ruler-card').innerHTML = `
        ${this.portrait(r, '', 'data-act="tab" data-arg="dynasty"')}
        <div>
          <div class="rc-name">${esc(g.fullName(r))}</div>
          <div class="rc-sub">Age ${g.age(r)} · reigning ${reign} yr${reign === 1 ? '' : 's'} · Gen. ${r.gen || 1}</div>
          ${this.statsHTML(r)}
          ${this.traitHTML(r)}
        </div>
        <div class="bars">${this.bar(f.stability, 100, f.stability > 60 ? '#5a8a3a' : f.stability > 30 ? '#c99a3a' : '#a33', 'Stability')}${this.bar(Math.min(f.prestige, 1000), 1000, '#7a4a9b', 'Prestige', Math.round(f.prestige))}</div>
        <div class="heir-line">${h ? this.portrait(h) + `<div><span class="muted">Heir:</span> <b>${esc(h.name)}</b>, age ${g.age(h)} ${h.traits.slice(0, 2).map(t => D.TRAITS[t].name).join(', ')}</div>` : '<div class="neg"><b>No heir!</b> Your dynasty hangs by a thread.</div>'}</div>`;
    },

    // ---------- tabs ----------
    renderTab() {
      const fn = { realm: this.tabRealm, court: this.tabCourt, dynasty: this.tabDynasty, diplomacy: this.tabDiplomacy, chronicle: this.tabChronicle, victory: this.tabVictory }[this.tab];
      const el = $('#tab-content'); const sc = el.parentElement.scrollTop;
      el.innerHTML = fn.call(this);
      el.parentElement.scrollTop = sc;
    },
    tabRealm() {
      const g = this.g, st = g.state, inc = g.realmIncome(), own = g.provincesOf(st.player);
      const cath = g.cathedralInfo();
      const totalPop = own.reduce((s, p) => s + p.pop, 0);
      let h = `<h3 class="sec">${A.icon('scroll')} State of the Realm</h3>
        <div class="kv"><span>Provinces</span><span>${own.length} / ${st.provinces.length}</span></div>
        <div class="kv"><span>Population</span><span>${Math.round(totalPop * 1000).toLocaleString()}</span></div>
        <div class="kv"><span>Yearly gold</span><span class="${inc.netGold >= 0 ? 'pos' : 'neg'}">${inc.netGold >= 0 ? '+' : ''}${fmt(inc.netGold)}</span></div>
        <div class="kv"><span>Yearly food</span><span class="${inc.netFood >= 0 ? 'pos' : 'neg'}">${inc.netFood >= 0 ? '+' : ''}${fmt(inc.netFood)}</span></div>
        <div class="kv"><span>Military strength</span><span>${fmt(g.strength(st.player))}</span></div>
        <h3 class="sec">${A.icon('coin')} Taxation</h3>
        <div class="tax-picker">${D.TAX_LEVELS.map((t, i) => `<button class="${st.tax === i ? 'sel' : ''}" data-act="tax" data-arg="${i}" data-tip="Gold ×${t.gold} · Unrest ${t.unrest >= 0 ? '+' : ''}${t.unrest}">${t.name}</button>`).join('')}</div>
        <h3 class="sec">${A.icon('action')} Royal Decrees <span class="muted" style="margin-left:auto">1 action each</span></h3>`;
      for (const d of g.decrees()) h += `<div class="card decree"><div class="d-text"><b>${d.name}</b>${d.desc}</div><div style="text-align:right">${Object.keys(d.cost).length ? this.cost(d.cost) : ''}<br><button class="btn btn-tiny" data-act="decree" data-arg="${d.id}" ${st.actions < 1 || !g.afford(d.cost) ? 'disabled' : ''}>Decree</button></div></div>`;
      h += `<h3 class="sec">${A.icon('church')} The Great Cathedral</h3>`;
      h += `<div class="card"><div class="lvl" style="margin:0 0 6px">${D.CATHEDRAL_STAGES.map((_, i) => `<i class="${i < st.cathedral ? 'on' : ''}" style="width:14px;height:14px"></i>`).join('')}</div>`;
      if (cath) h += `<p>Next: <b>${cath.name}</b> ${this.cost(cath.cost)}</p><p class="muted">${st.cathedralCooldown ? `Masons at work: ${st.cathedralCooldown} more year(s).` : 'Each stage costs 1 action and grants prestige and stability.'}</p><button class="btn btn-small" data-act="cathedral" ${st.cathedralCooldown || st.actions < 1 || !g.afford(cath.cost) ? 'disabled' : ''}>Raise the ${cath.name}</button>`;
      else h += `<p><b>The Great Cathedral stands complete</b>, a wonder for the ages.</p>`;
      h += `</div>`;
      if (st.modifiers.length) { h += `<h3 class="sec">Conditions</h3>` + st.modifiers.map(m => `<div class="mod"><b>${m.name}</b> — ${m.desc} <span class="muted">(${m.turns} yr)</span></div>`).join(''); }
      return h;
    },
    tabCourt() {
      const g = this.g, st = g.state;
      let h = `<h3 class="sec">${A.icon('people')} The Royal Council</h3>`;
      for (const role of Object.keys(D.COUNCIL_ROLES)) {
        const R = D.COUNCIL_ROLES[role], c = g.ch(st.council[role]);
        if (!c || !g.alive(c)) { h += `<div class="card"><h4>${R.name}</h4><p class="neg">Vacant!</p><p class="muted">${R.desc}</p><button class="btn btn-small" data-act="appoint" data-arg="${role}">Appoint</button></div>`; continue; }
        const loy = g.loyalty(c);
        h += `<div class="card"><div class="card-row">${this.portrait(c)}<div style="flex:1"><h4>${R.name}: ${esc(c.name)}</h4><p class="muted">Age ${g.age(c)} · ${R.stat.toUpperCase()} <b>${g.stat(c, R.stat)}</b></p>${this.traitHTML(c)}
          ${this.bar(loy, 100, loy > 60 ? '#5a8a3a' : loy > 30 ? '#c99a3a' : '#a33', 'Loyalty')}
          </div></div><p class="muted">${R.desc}</p><button class="btn btn-tiny" data-act="appoint" data-arg="${role}">Replace (1 action)</button></div>`;
      }
      const sp = g.ch(g.ruler().spouse);
      h += `<h3 class="sec">${A.icon('heart')} Royal Consort</h3>`;
      h += sp && g.alive(sp) ? `<div class="card card-row">${this.portrait(sp)}<div><h4>${esc(sp.name)} of House ${esc(sp.dynasty)}</h4><p class="muted">Age ${g.age(sp)}</p>${this.statsHTML(sp)}${this.traitHTML(sp)}</div></div>` : `<div class="card"><p class="muted">The sovereign is unwed.</p><button class="btn btn-small" data-act="tab" data-arg="dynasty">Seek a match</button></div>`;
      return h;
    },
    tabDynasty() {
      const g = this.g, st = g.state, f = g.player(), r = g.ruler(), heir = g.heir();
      const members = g.dynastyMembers();
      const gens = {};
      for (const c of members) (gens[c.gen] = gens[c.gen] || []).push(c);
      let h = `<div style="display:flex;align-items:center;gap:10px">${A.shield(f.color, f.banner, 40, f.charge)}<div><h3 class="sec" style="border:none;margin:0">House ${esc(st.dynasty.name)}</h3><p class="muted" style="margin:0">${members.length} living members · ${st.dynasty.rulers.length} ruler${st.dynasty.rulers.length > 1 ? 's' : ''}</p></div></div>`;
      const line = g.lineOfSuccession().slice(0, 5);
      h += `<h3 class="sec">${A.icon('crown')} Line of Succession</h3><ol style="margin:0 0 12px;padding-left:20px;font-size:14px">${line.map(c => `<li>${esc(c.name)} <span class="muted">(${g.age(c)})</span></li>`).join('') || '<li class="neg">None — the dynasty will end!</li>'}</ol>`;
      for (const gen of Object.keys(gens).sort((a, b) => a - b)) {
        h += `<div class="gen-row"><div class="gen-label">${['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'][gen] || gen + 'th'} Generation</div>`;
        for (const c of gens[gen].sort((a, b) => a.born - b.born)) {
          const age = g.age(c), isR = c.id === r.id, isH = heir && heir.id === c.id;
          const sp = g.ch(c.spouse);
          let acts = '';
          if (c.fid !== st.player) acts += `<div class="meta">Married into ${g.factionName(c.fid)}</div>`;
          else {
            if (age >= 6 && age < 16) acts += `<label class="meta">Education: <select data-change="edu" data-arg="${c.id}"><option value="">— tutor —</option>${Object.keys(D.EDUCATION).map(k => `<option value="${k}" ${c.education === k ? 'selected' : ''}>${D.EDUCATION[k].name}</option>`).join('')}</select></label>`;
            if (!isR && !isH && r.children.includes(c.id)) acts += `<button class="btn btn-tiny" data-act="heir" data-arg="${c.id}" ${st.actions < 1 || f.prestige < 60 ? 'disabled' : ''} data-tip="Costs 1 action and 60 prestige. The passed-over heir may grow ambitious.">Name heir</button> `;
            if (age >= 16 && (!sp || !g.alive(sp))) acts += `<button class="btn btn-tiny" data-act="match-local" data-arg="${c.id}" ${st.actions < 1 ? 'disabled' : ''} data-tip="A local noble match. 1 action, 50 gold.">Local match</button> <button class="btn btn-tiny" data-act="match-foreign" data-arg="${c.id}" ${st.actions < 1 ? 'disabled' : ''} data-tip="A royal match with a foreign court improves relations. 1 action.">Royal match</button>`;
          }
          h += `<div class="member ${isR ? 'is-ruler' : ''} ${isH ? 'is-heir' : ''}">${this.portrait(c)}<div><h5>${isR ? '♛ ' : isH ? '⚜ ' : ''}${esc(g.shortName(c))}</h5><div class="meta">${c.sex === 'M' ? '♂' : '♀'} age ${age}${sp ? ` · wed to ${esc(sp.name)}${sp.died ? ' (†)' : ''}` : ''}${c.children.length ? ` · ${c.children.length} child${c.children.length > 1 ? 'ren' : ''}` : ''}</div>${this.traitHTML(c)}${acts}</div></div>`;
        }
        h += `</div>`;
      }
      h += `<h3 class="sec">${A.icon('scroll')} Rulers of House ${esc(st.dynasty.name)}</h3><div class="ruler-list">`;
      for (const id of st.dynasty.rulers) { const c = g.ch(id); h += `<div class="past">${this.portrait(c)}<div><b>${esc(g.shortName(c))}</b><br><span class="muted">${c.reignStart}–${c.died || (c.abdicated ? 'abdicated' : (c.id === r.id ? 'present' : ''))}${c.cause ? ', died ' + esc(c.cause) : ''}</span></div></div>`; }
      h += `</div>`;
      const dead = Object.values(st.chars).filter(c => c.dynasty === st.dynasty.name && c.gen > 0 && c.died && !st.dynasty.rulers.includes(c.id));
      if (dead.length) h += `<details class="more"><summary>The departed (${dead.length})</summary>${dead.map(c => `<p class="muted">${esc(c.name)} (${c.born}–${c.died}), ${esc(c.cause || '')}</p>`).join('')}</details>`;
      return h;
    },
    tabDiplomacy() {
      const g = this.g, st = g.state;
      let h = `<h3 class="sec">${A.icon('scroll')} The Courts of the Realm</h3><p class="muted">Diplomatic and covert actions cost 1 royal action.</p>`;
      for (const f of st.factions) {
        if (f.isPlayer) continue;
        if (!f.alive) { h += `<div class="card fac"><div class="fac-head">${this.shield(f.id, 26)}<h4 style="color:#888;text-decoration:line-through">${esc(f.name)}</h4><span class="treaty dead">fallen</span></div></div>`; continue; }
        const tr = g.treaty(st.player, f.id) || 'none', rel = g.rel(f.id), r = g.ruler(f.id);
        const ratio = g.strength(f.id) / Math.max(1, g.strength(st.player));
        const truce = g.truce(st.player, f.id);
        h += `<div class="card fac"><div class="fac-head">${this.shield(f.id, 26)}<h4>${esc(f.name)}</h4><span class="treaty ${tr}">${tr === 'none' ? (truce ? `truce ${truce}y` : 'neutral') : tr}</span></div>
          <div class="card-row" style="margin-top:6px">${this.portrait(r)}<div style="flex:1;font-size:13px"><b>${esc(g.fullName(r))}</b><br><span class="muted">House ${esc(f.dynasty)} · age ${g.age(r)} · ${f.personality}</span>
          ${this.bar(rel + 100, 200, rel > 30 ? '#5a8a3a' : rel > -30 ? '#c99a3a' : '#a33', 'Relations', (rel > 0 ? '+' : '') + rel)}
          <div class="kv"><span>Their strength</span><span class="${ratio > 1.2 ? 'neg' : ratio < 0.8 ? 'pos' : ''}">${fmt(g.strength(f.id))} (${ratio > 1.2 ? 'stronger' : ratio < 0.8 ? 'weaker' : 'equal'})</span></div>
          <div class="kv"><span>Provinces</span><span>${g.provincesOf(f.id).length}</span></div>
          </div></div>
          <div class="btn-row">${g.diploOptions(f.id).filter(o => o.ok).map(o => `<button class="btn btn-tiny ${o.danger ? 'btn-red' : ''}" data-act="diplo" data-arg="${o.id}" data-fid="${f.id}" data-tip="<b>${o.name}</b><br>${o.desc}${o.cost ? '<br>Cost: ' + o.cost.gold + ' gold' : ''}" ${st.actions < 1 ? 'disabled' : ''}>${o.name.replace('Propose ', '').replace('Send Envoy with ', '')}</button>`).join('')}</div>
          <details class="more"><summary>Covert schemes</summary><div class="btn-row">${g.spyOptions(f.id).map(o => `<button class="btn btn-tiny ${o.danger ? 'btn-red' : ''}" data-act="spy" data-arg="${o.id}" data-fid="${f.id}" data-tip="<b>${o.name}</b><br>${o.desc}<br>Cost: ${o.cost.gold} gold" ${st.actions < 1 ? 'disabled' : ''}>${o.name}</button>`).join('')}</div></details>
        </div>`;
      }
      return h;
    },
    tabChronicle() {
      const st = this.g.state;
      return `<h3 class="sec">${A.icon('scroll')} The Royal Chronicle</h3>` + st.log.slice(0, 150).map(l => `<div class="log-entry ${l.type}"><span class="y">${l.year}</span>${esc(l.text)}</div>`).join('');
    },
    tabVictory() {
      const g = this.g;
      let h = `<h3 class="sec">${A.icon('crown')} Paths to Eternal Glory</h3><p class="muted">Achieve any one to secure your legacy. You may continue reigning afterwards.</p>`;
      for (const v of g.victoryProgress()) h += `<div class="card vic ${v.done ? 'done' : ''}"><h4><span>${v.done ? '✦ ' : ''}${v.name}</span></h4><p>${v.desc}</p>${this.bar(v.cur, v.max, v.done ? '#c99a3a' : '#7a4a9b', v.detail, '')}</div>`;
      const s = g.state.stats;
      h += `<h3 class="sec">Deeds</h3><div class="kv"><span>Score</span><span>${g.score()}</span></div><div class="kv"><span>Battles won / lost</span><span>${s.battlesWon} / ${s.battlesLost}</span></div><div class="kv"><span>Provinces conquered</span><span>${s.conquered}</span></div><div class="kv"><span>Rulers of the house</span><span>${g.state.dynasty.rulers.length}</span></div>`;
      h += `<div class="btn-row" style="margin-top:14px"><button class="btn btn-small" data-act="howto">The Art of Rule</button><button class="btn btn-small" data-act="menu">Menu</button></div>`;
      return h;
    },

    // ---------- right panel ----------
    renderDetail() {
      const g = this.g, st = g.state, el = $('#detail');
      if (this.army && this.army.size > 0) { el.innerHTML = this.armyDetail(this.army); return; }
      if (this.selected == null) {
        el.innerHTML = `<div class="empty-detail"><div class="big-icon">⚜</div><p>Select a province on the map to govern it, or click one of your army banners to command it.</p>
          <ul class="help-list"><li>Drag to pan, scroll or pinch to zoom.</li><li>Each year you have <b>royal actions</b> for decrees, diplomacy and schemes.</li><li>Buildings and recruits cost only resources.</li><li>Armies may march twice a year, but an attack ends their march.</li></ul></div>`;
        return;
      }
      const pid = this.selected, p = st.provinces[pid], w = g.world.provinces[pid], t = D.TERRAIN[w.terrain];
      const mine = p.owner === st.player;
      let h = `<div class="prov-head">${this.shield(p.owner, 34)}<div><h2>${esc(w.name)}</h2><div class="sub">${t.name}${w.coastal ? ', coastal' : ''} · ${esc(g.factionName(p.owner))}${g.isCapital(pid) ? ' · <b>Capital</b>' : ''}</div></div></div>`;
      h += `<div class="kv"><span>Population</span><span>${Math.round(p.pop * 1000).toLocaleString()}</span></div>
        <div class="kv"><span>Development</span><span>${p.dev}</span></div>
        <div class="kv"><span>Garrison</span><span>${Math.round(p.garrison)}${mine ? ' / ' + g.garrisonCap(p) : ''}</span></div>
        <div class="kv"><span>Defence</span><span>×${(t.defense * (1 + p.buildings.walls * 0.3)).toFixed(2)}</span></div>
        ${this.bar(p.unrest, 100, p.unrest > 60 ? '#a33' : p.unrest > 35 ? '#c97a3a' : '#5a8a3a', 'Unrest' + (mine ? ` (→ ${Math.round(g.unrestTarget(p))})` : ''))}`;
      if (p.conquered > 0) h += `<p class="muted">Recently conquered: output reduced, ${p.conquered} years until the locals accept your rule.</p>`;
      if (mine) {
        const inc = g.provinceIncome(pid);
        h += `<h3 class="sec">Yields per year</h3><div class="cost" style="font-size:13px">${A.icon('coin', 14)}${fmt(inc.gold)} ${A.icon('wheat', 14)}${fmt(inc.food)}<span class="muted">(−${fmt(inc.foodUse)})</span> ${A.icon('log', 14)}${fmt(inc.wood)} ${A.icon('stone', 14)}${fmt(inc.stone)} ${A.icon('sword', 14)}${fmt(inc.men)}</div>`;
        h += `<h3 class="sec">${A.icon('tower')} Buildings</h3><div class="build-grid">`;
        for (const b of Object.keys(D.BUILDINGS)) {
          const B = D.BUILDINGS[b], lvl = p.buildings[b], err = g.canBuild(pid, b);
          h += `<div class="bld">${A.icon(B.icon, 22)}<div><b>${B.name}</b><span class="lvl">${[0, 1, 2].map(i => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</span><div class="desc">${B.desc}</div>${lvl < 3 ? this.cost(g.buildCost(pid, b)) : ''}</div>${lvl < 3 ? `<button class="btn btn-tiny" data-act="build" data-arg="${b}" ${err ? `disabled data-tip="${err}"` : ''}>Build</button>` : '<span class="muted">max</span>'}</div>`;
        }
        h += `</div><h3 class="sec">${A.icon('sword')} Levy Troops</h3>`;
        h += `<div class="btn-row">${[100, 250, 500].map(n => { const c = g.recruitCost(n); return `<button class="btn btn-small" data-act="recruit" data-arg="${n}" ${st.provinces[pid].conquered > 3 || st.player !== p.owner || g.player().res.gold < c.gold || g.player().res.men < c.men ? 'disabled' : ''} data-tip="${c.gold} gold, ${c.men} manpower">${n} men</button>`; }).join('')}</div>`;
        if (p.conquered > 3) h += `<p class="muted">The locals will not yet take up arms for you.</p>`;
      } else {
        const est = g.estimateDefense(st.player, pid);
        h += `<h3 class="sec">Intelligence</h3><p>Estimated defensive strength: <b>${fmt(est)}</b></p>`;
        if (p.owner >= 0) { const tr = g.treaty(st.player, p.owner); h += `<p class="muted">${tr === 'war' ? 'You are at war with this realm. March an adjacent army here to attack.' : 'You must declare war (Diplomacy tab) before attacking this realm.'}</p>`; }
        else h += `<p class="muted">Held by free lords. Any adjacent army may attack it.</p>`;
        h += `<div class="btn-row">${p.owner >= 0 ? `<button class="btn btn-small" data-act="tab" data-arg="diplomacy">Diplomacy</button>` : ''}</div>`;
      }
      const armies = st.armies.filter(a => a.prov === pid && a.size > 0);
      if (armies.length) {
        h += `<h3 class="sec">Armies here</h3>`;
        for (const a of armies) { const c = g.commanderOf(a); h += `<div class="card army-card" data-act="select-army" data-arg="${a.id}"><div><b>${esc(g.factionName(a.owner))}</b> — ${a.size} men<br><span class="muted">${c ? 'Led by ' + esc(c.name) : 'No commander'}${a.owner === st.player ? (a.mp > 0 ? ` · ${a.mp} march${a.mp > 1 ? 'es' : ''} left` : ' · exhausted') : ''}</span></div>${this.shield(a.owner, 22)}</div>`; }
      }
      el.innerHTML = h;
    },
    armyDetail(a) {
      const g = this.g, st = g.state, c = g.commanderOf(a), mine = a.owner === st.player;
      const p = g.world.provinces[a.prov];
      let h = `<div class="prov-head">${this.shield(a.owner, 34)}<div><h2>${mine ? 'Royal Host' : esc(g.factionName(a.owner)) + (a.owner < 0 ? ' Rebels' : ' Army')}</h2><div class="sub">at ${esc(p.name)}</div></div></div>`;
      h += `<div class="kv"><span>Soldiers</span><span>${a.size}</span></div><div class="kv"><span>Experience</span><span>${'★'.repeat(Math.round(a.xp)) || '—'}</span></div>`;
      if (mine) h += `<div class="kv"><span>Marches left</span><span>${a.mp}</span></div><div class="kv"><span>Upkeep</span><span>${(a.size / 100 * 2.4).toFixed(0)} gold, ${(a.size / 100 * 2.2).toFixed(0)} food</span></div>`;
      h += `<h3 class="sec">Commander</h3>`;
      h += c ? `<div class="card card-row">${this.portrait(c)}<div><h4>${esc(g.shortName(c))}</h4><p class="muted">Martial ${g.stat(c, 'mar')}</p>${this.traitHTML(c)}</div></div>` : `<p class="muted">No commander. A captain leads by default (martial 5).</p>`;
      if (mine) {
        const r = g.ruler();
        h += `<div class="btn-row">`;
        if (!c || c.id !== r.id) h += `<button class="btn btn-tiny" data-act="lead" data-tip="The sovereign takes personal command: their martial skill leads, victories bring prestige — but they may fall in battle." ${g.age(r) < 16 ? 'disabled' : ''}>Sovereign leads</button>`;
        const marshal = g.ch(st.council.marshal);
        if (marshal && g.alive(marshal) && (!c || c.id !== marshal.id)) h += `<button class="btn btn-tiny" data-act="lead-marshal">Marshal leads</button>`;
        h += `</div>`;
        const enemiesHere = st.armies.filter(x => x.prov === a.prov && x.size > 0 && g.hostile(a.owner, x.owner));
        h += `<h3 class="sec">Orders</h3>`;
        if (a.mp > 0) h += `<p class="muted">Click a highlighted province to march. Red borders mark attacks.</p>`;
        else h += `<p class="muted">This army has marched as far as it can this year.</p>`;
        h += `<div class="btn-row">`;
        if (enemiesHere.length && a.mp > 0) h += `<button class="btn btn-small btn-red" data-act="engage">Engage the enemy here</button>`;
        h += `<button class="btn btn-small" data-act="split" ${a.size < 200 ? 'disabled' : ''}>Split</button><button class="btn btn-small" data-act="disband" data-tip="Return 70% of the men to the manpower pool.">Disband</button><button class="btn btn-small" data-act="deselect">Done</button></div>`;
      } else {
        h += `<p class="muted">Estimated strength: ${fmt(a.size * (1 + a.xp * 0.12))}</p><div class="btn-row"><button class="btn btn-small" data-act="deselect">Close</button></div>`;
      }
      return h;
    },

    // ---------- selection ----------
    selectProvince(pid) {
      this.army = null; this.map.selectedArmy = null; this.map.moveTargets = [];
      this.selected = pid; this.map.selected = pid; this.hint(null);
      this.renderDetail();
      if (pid != null && window.innerWidth <= 900) { $('#right-panel').classList.add('open'); $('#left-panel').classList.remove('open'); }
    },
    selectArmy(a) {
      this.army = a; this.map.selectedArmy = a; this.selected = a.prov; this.map.selected = a.prov;
      const targets = this.g.armyMoveTargets(a);
      this.map.moveTargets = targets;
      if (a.owner === this.g.state.player) this.hint(a.mp > 0 ? (targets.length ? 'Choose where to march — red means battle' : 'No valid destinations') : 'This army has no marches left this year');
      this.renderDetail();
      if (window.innerWidth <= 900) $('#right-panel').classList.add('open');
    },
    async onMapClick(pid, army) {
      if (this.busy) return;
      const g = this.g, st = g.state;
      if (this.army && pid != null && this.map.moveTargets.includes(pid) && !(army && army.owner === st.player && army.prov !== this.army.prov && false)) {
        const a = this.army, from = a.prov;
        const res = g.moveArmy(a, pid);
        if (res.ok) {
          this.map.animateArmy(res.merged || a, from, pid);
          if (res.battle) {
            this.busy = true;
            this.map.battleEffect(pid);
            await this.wait(500);
            await this.showBattle(res.battle);
            this.busy = false;
            this.map.dirtyOwners = true;
            await this.processQueue();
            if (a.size > 0) this.selectArmy(a); else this.selectProvince(pid);
          } else if (res.merged) { this.selectArmy(res.merged); } else this.selectArmy(a);
          this.refresh();
        }
        return;
      }
      if (army) { this.selectArmy(army); return; }
      this.selectProvince(pid);
    },
    onHover(pid, x, y, army) {
      if (pid == null && !army) { this.hideTip(); return; }
      const g = this.g, st = g.state;
      if (army) {
        const c = g.commanderOf(army);
        this.showTip(`<b>${esc(g.factionName(army.owner))}${army.owner < 0 ? ' rebels' : ''}</b><br>${army.size} men${c ? '<br>Led by ' + esc(c.name) : ''}`, x, y); return;
      }
      const p = st.provinces[pid], w = g.world.provinces[pid];
      let tip = `<b>${esc(w.name)}</b> <span class="muted">${D.TERRAIN[w.terrain].name}</span><br>${esc(g.factionName(p.owner))}${g.isCapital(pid) ? ' (capital)' : ''}<br>Pop ${Math.round(p.pop * 1000).toLocaleString()} · Unrest ${Math.round(p.unrest)} · Garrison ${Math.round(p.garrison)}`;
      if (this.army && this.map.moveTargets.includes(pid)) tip += `<br><span style="color:${g.isAttack(this.army, pid) ? '#f08a7a' : '#9fd88a'}">${g.isAttack(this.army, pid) ? '⚔ Attack — est. defence ' + fmt(g.estimateDefense(st.player, pid)) + ' vs your ' + fmt(this.army.size * (1 + this.army.xp * 0.12)) : '➜ March here'}</span>`;
      this.showTip(tip, x, y);
    },

    // ---------- actions ----------
    async onAction(e) {
      const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
      const g = this.g, act = el.dataset.act, arg = el.dataset.arg, fid = el.dataset.fid != null ? +el.dataset.fid : null;
      const done = (r, okMsg) => { if (!r) return; if (r.ok === false) this.toast(r.msg, true); else if (r.msg || okMsg) this.toast(r.msg || okMsg); this.map.dirtyOwners = true; this.refresh(); };
      switch (act) {
        case 'tab': this.tab = arg; document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('active', x.dataset.tab === arg)); this.renderTab(); if (window.innerWidth <= 900) { $('#left-panel').classList.add('open'); $('#right-panel').classList.remove('open'); } break;
        case 'tax': g.state.tax = +arg; this.refresh(); break;
        case 'decree': done(g.decree(arg)); break;
        case 'cathedral': { const r = g.buildCathedral(); done(r, 'The masons begin their work.'); if (r.ok) this.map.floatText(g.player().capital, '+40 prestige', '#e0c0ff'); break; }
        case 'build': { const r = g.build(this.selected, arg); done(r, `${D.BUILDINGS[arg].name} constructed.`); if (r.ok) this.map.floatText(this.selected, D.BUILDINGS[arg].name, '#f4e4b0'); break; }
        case 'recruit': { const r = g.recruit(this.selected, +arg); done(r, `${arg} men answer the call.`); if (r.ok) { this.map.floatText(this.selected, `+${arg} men`, '#f4e4b0'); this.selectArmy(r.army); } break; }
        case 'select-army': { const a = g.state.armies.find(x => x.id === +arg); if (a) this.selectArmy(a); break; }
        case 'deselect': this.selectProvince(this.selected); break;
        case 'split': { const b = g.splitArmy(this.army); if (b) { this.toast('The host divides.'); this.selectArmy(b); } break; }
        case 'disband': g.disband(this.army); this.selectProvince(this.selected); this.refresh(); break;
        case 'lead': g.leadArmy(this.army); this.toast(`${g.ruler().name} takes personal command.`); this.refresh(); break;
        case 'lead-marshal': { g.state.armies.forEach(x => { if (x.commander === g.state.council.marshal) x.commander = null; }); this.army.commander = g.state.council.marshal; this.refresh(); break; }
        case 'engage': {
          const a = this.army; this.busy = true; a.mp = 0; a.moved = true;
          const rep = g.battle(a, a.prov); this.map.battleEffect(a.prov); await this.wait(400); await this.showBattle(rep); this.busy = false; await this.processQueue();
          if (a.size > 0) this.selectArmy(a); else this.selectProvince(rep.pid); this.refresh(); break;
        }
        case 'diplo': {
          const r = g.diplo(arg, fid);
          if (r && r.demand) {
            const ok = await this.confirm('Terms of Peace', `${esc(g.state.factions[fid].name)} will only accept peace for <b>${r.demand} gold</b>.`, 'diplomacy', `Pay ${r.demand} gold`, 'Fight on', g.player().res.gold >= r.demand);
            if (ok) { g.payForPeace(fid, r.demand); this.toast('Peace is bought, at a price.'); } else this.toast('The war continues.');
            this.refresh();
          } else done(r);
          if (r && r.ok) await this.processQueue();
          break;
        }
        case 'spy': { const r = g.spy(arg, fid); done(r); await this.processQueue(); break; }
        case 'heir': done(g.designateHeir(+arg), 'A new heir is proclaimed.'); break;
        case 'match-local': { const r = g.localMatch(+arg); done(r, r.ok ? `A wedding is held: ${r.spouse.name} of House ${r.spouse.dynasty}.` : null); break; }
        case 'match-foreign': await this.showForeignMatch(+arg); break;
        case 'appoint': await this.showAppoint(arg); break;
        case 'howto': this.showHowTo(); break;
        case 'menu': this.emitMenu && this.emitMenu(); break;
      }
    },
    onChange(e) {
      const el = e.target.closest('[data-change]'); if (!el) return;
      if (el.dataset.change === 'edu') { this.g.setEducation(+el.dataset.arg, el.value || null); this.toast(el.value ? `Tutors engaged in ${D.EDUCATION[el.value].name}.` : 'Education cleared.'); }
    },
    wait(ms) { return new Promise(r => setTimeout(r, ms)); },

    // ---------- modals ----------
    modal(html, cls = '') {
      return new Promise(resolve => {
        const root = $('#modal-root');
        root.innerHTML = `<div class="modal parchment ${cls}">${html}</div>`;
        root.classList.add('show');
        this._resolve = v => { root.classList.remove('show'); root.innerHTML = ''; resolve(v); };
        root.querySelectorAll('[data-close]').forEach(b => b.onclick = () => this._resolve(b.dataset.close));
      });
    },
    sceneHeader(scene, seed, portraitId, shieldFid) {
      const g = this.g;
      return `<div class="modal-scene">${A.scene(scene, seed || g.state.turn + 1)}${shieldFid != null ? `<div class="scene-shield">${this.shield(shieldFid, 46)}</div>` : ''}${portraitId ? this.portrait(g.ch(portraitId), 'scene-portrait') : ''}</div>`;
    },
    confirm(title, text, scene, yes, no, yesEnabled = true) {
      return this.modal(`${this.sceneHeader(scene)}<div class="modal-body"><h2>${title}</h2><p class="story">${text}</p><div class="modal-actions"><button class="btn btn-gold" data-close="yes" ${yesEnabled ? '' : 'disabled'}>${yes}</button><button class="btn" data-close="no">${no}</button></div></div>`).then(v => v === 'yes');
    },
    notice(title, text, scene, portrait, shield) {
      return this.modal(`${this.sceneHeader(scene, null, portrait, shield)}<div class="modal-body"><h2>${esc(title)}</h2><p class="story">${text}</p><div class="modal-actions"><button class="btn btn-gold" data-close="ok">So be it</button></div></div>`);
    },
    async showEvent(item) {
      const g = this.g, ev = G.Events[item.ev]; if (!ev) return;
      const ctx = item.ctx || {};
      const choices = ev.choices(g, ctx);
      const portrait = ev.portrait ? ev.portrait(g, ctx) : null;
      const html = `${this.sceneHeader(ev.scene, g.state.turn * 13 + ev.id.length, portrait)}<div class="modal-body"><h2>${esc(ev.title)}</h2><p class="story">${esc(ev.text(g, ctx))}</p>
        <div class="choices">${choices.map((c, i) => `<button class="choice" data-close="${i}" ${c.disabled ? 'disabled' : ''}>${esc(c.text)}${c.tip ? `<span class="tip">${esc(c.tip)}</span>` : ''}</button>`).join('')}</div></div>`;
      const idx = await this.modal(html);
      const ch = choices[+idx];
      const result = ch.effect(g, ctx);
      g.log(`${ev.title}: ${ch.text}`, 'info');
      this.map.dirtyOwners = true;
      this.refresh();
      if (result) await this.modal(`<div class="modal-body"><h2>${esc(ev.title)}</h2><div class="result">${esc(result)}</div><div class="modal-actions"><button class="btn btn-gold" data-close="ok">Continue</button></div></div>`);
    },
    async showBattle(rep) {
      const g = this.g, st = g.state;
      const pl = st.player;
      const involved = rep.attacker === pl || rep.defender === pl;
      const playerWon = involved && ((rep.attacker === pl) === rep.attWin);
      const ac = g.ch(rep.attCommander), dc = g.ch(rep.defCommander);
      const side = (fid, size, loss, c, label) => `<div class="battle-side">${c ? this.portrait(c) : `<div style="display:flex;justify-content:center">${this.shield(fid, 44)}</div>`}<h4>${esc(g.factionName(fid))}${fid < 0 ? (label === 'att' ? ' rebels' : '') : ''}</h4><div class="muted">${c ? esc(c.name) : (label === 'def' && rep.garrison ? 'Garrison & levies' : 'Captains')}</div><div class="num">${fmt(size)}</div><div class="loss">−${fmt(loss)} fallen</div></div>`;
      const title = `The Battle of ${rep.province}`;
      const outcome = involved ? (playerWon ? 'Victory!' : 'Defeat') : (rep.attWin ? 'Attackers prevail' : 'Defenders hold');
      const html = `<canvas class="battle-canvas" id="battle-cv" width="820" height="220"></canvas><div class="modal-body"><h2>${esc(title)}</h2>
        <div class="outcome ${involved ? (playerWon ? 'win' : 'lose') : ''}" id="battle-outcome" style="opacity:0;transition:opacity .6s">${outcome}</div>
        <div class="battle-cols">${side(rep.attacker, rep.attSize, rep.attLoss, ac, 'att')}<div class="vs">⚔</div>${side(rep.defender, rep.defSize, rep.defLoss, dc, 'def')}</div>
        <p class="muted" style="text-align:center">${rep.terrain}${rep.walls ? ` · walls level ${rep.walls}` : ''}${rep.captured ? ` · <b>${esc(rep.province)} has fallen to ${esc(g.factionName(rep.attacker))}</b>` : ''}</p>
        ${rep.events.map(e => `<div class="result">${esc(e)}</div>`).join('')}
        <div class="modal-actions"><button class="btn btn-gold" data-close="ok">Onward</button></div></div>`;
      const p = this.modal(html, 'wide');
      this.animateBattle($('#battle-cv'), rep, g.factionColor(rep.attacker), g.factionColor(rep.defender), () => { const o = $('#battle-outcome'); if (o) o.style.opacity = 1; });
      await p;
    },
    animateBattle(cv, rep, colA, colD, onDone) {
      if (!cv) return;
      const ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
      const r = new G.RNG(rep.atk + rep.def);
      const nA = G.clamp(Math.round(Math.sqrt(rep.attSize) * 1.6), 12, 90), nD = G.clamp(Math.round(Math.sqrt(rep.defSize) * 1.6), 12, 90);
      const mk = (n, side) => Array.from({ length: n }, (_, i) => ({ x: side < 0 ? r.range(20, 170) : r.range(W - 170, W - 20), y: r.range(90, 185), side, alive: true, ph: r.range(0, 6), sp: r.range(0.8, 1.2) }));
      const A2 = mk(nA, -1), D2 = mk(nD, 1);
      const lossA = rep.attLoss / Math.max(1, rep.attSize), lossD = rep.defLoss / Math.max(1, rep.defSize);
      const dust = [];
      const t0 = performance.now();
      let doneFired = false;
      const hills = [];
      for (let i = 0; i <= 8; i++) hills.push(70 + r.range(-15, 10));
      const frame = now => {
        if (!document.body.contains(cv)) return;
        const t = (now - t0) / 1000;
        // background painting
        const sky = ctx.createLinearGradient(0, 0, 0, 90); sky.addColorStop(0, '#8aa0b8'); sky.addColorStop(1, '#e0cfa0');
        ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#7a8a5a'; ctx.beginPath(); ctx.moveTo(0, H); hills.forEach((hy, i) => ctx.lineTo(i * W / 8, hy)); ctx.lineTo(W, H); ctx.fill();
        ctx.fillStyle = '#6a7a48'; ctx.fillRect(0, 85, W, H);
        ctx.fillStyle = 'rgba(80,90,50,0.4)'; for (let i = 0; i < 60; i++) ctx.fillRect((i * 97) % W, 90 + (i * 53) % 110, 6, 1);
        const advance = Math.min(1, t / 1.6);
        const clash = t > 1.6 && t < 3.6;
        const after = t >= 3.6;
        const all = A2.concat(D2);
        for (const s of all) {
          const loss = s.side < 0 ? lossA : lossD;
          const idx = (s.side < 0 ? A2 : D2).indexOf(s) / (s.side < 0 ? nA : nD);
          if (clash && s.alive && idx < loss * Math.min(1, (t - 1.6) / 2)) { s.alive = false; s.fallT = t; }
          if (!after && t > 3.6 && idx < loss) s.alive = false;
          const lostSide = (s.side < 0) !== rep.attWin ? true : false; // side that lost
          let x = s.x + (s.side < 0 ? 1 : -1) * advance * (W / 2 - 150) * s.sp;
          if (clash) x += Math.sin(t * 12 + s.ph) * 2;
          if (after && lostSide) x += (s.side < 0 ? -1 : 1) * (t - 3.6) * 120 * s.sp;
          const y = s.y + (s.alive ? Math.sin(t * 8 * s.sp + s.ph) * (advance < 1 ? 1.5 : 0.5) : 0);
          const col = s.side < 0 ? colA : colD;
          ctx.save(); ctx.translate(x, y);
          if (!s.alive) { ctx.rotate(s.side < 0 ? -1.4 : 1.4); ctx.globalAlpha = 0.7; }
          ctx.fillStyle = '#2a1a0e'; ctx.fillRect(-1.5, -10, 3, 10);
          ctx.fillStyle = col; ctx.fillRect(-3, -9, 6, 6);
          ctx.fillStyle = '#d8c0a0'; ctx.beginPath(); ctx.arc(0, -12, 2.2, 0, 6.3); ctx.fill();
          ctx.strokeStyle = '#3a2a18'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(s.side < 0 ? 3 : -3, -4); ctx.lineTo(s.side < 0 ? 8 : -8, -20); ctx.stroke();
          ctx.restore();
          if (clash && s.alive && Math.random() < 0.02) dust.push({ x, y: y - 6, t, r: 4 + Math.random() * 8 });
        }
        for (let i = dust.length - 1; i >= 0; i--) { const d = dust[i]; const k = (t - d.t) / 1.5; if (k > 1) { dust.splice(i, 1); continue; } ctx.fillStyle = `rgba(210,195,165,${0.5 * (1 - k)})`; ctx.beginPath(); ctx.arc(d.x, d.y - k * 20, d.r * (1 + k), 0, 6.3); ctx.fill(); }
        // banners
        for (const [sx, col, s] of [[40, colA, -1], [W - 40, colD, 1]]) { const bx = sx + (s < 0 ? 1 : -1) * advance * 80; ctx.strokeStyle = '#2a1a0e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, 120); ctx.lineTo(bx, 60); ctx.stroke(); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(bx, 60); for (let k = 0; k <= 6; k++) ctx.lineTo(bx - s * k * 4, 60 + Math.sin(t * 5 - k) * 2 + k * 0.5); ctx.lineTo(bx - s * 24, 78); ctx.lineTo(bx, 76); ctx.fill(); }
        // grain/vignette
        const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.6); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(30,15,5,0.5)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
        if (t > 4 && !doneFired) { doneFired = true; onDone && onDone(); }
        if (t < 7) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    },
    async showSuccession(item) {
      const g = this.g, old = g.ch(item.old), nw = g.ch(item.next);
      const regency = g.age(nw) < 16;
      const html = `${this.sceneHeader('succession')}<div class="modal-body"><h2>The ${old.sex === 'M' ? 'King' : 'Queen'} is Dead — Long Live the ${nw.sex === 'M' ? 'King' : 'Queen'}!</h2>
        <div class="succ"><figure style="margin:0">${this.portrait(old)}<figcaption>${esc(g.shortName(old))}<br><span class="muted">${old.reignStart}–${old.died || g.state.year}</span></figcaption></figure><div class="arrow">➜</div><figure style="margin:0">${this.portrait(nw)}<figcaption>${esc(g.fullName(nw))}<br><span class="muted">age ${g.age(nw)}</span></figcaption></figure></div>
        <p class="story">${esc(g.shortName(old))} died ${esc(old.cause || '')}, after a reign of ${(old.died || g.state.year) - old.reignStart} years. The bells toll from every tower as ${esc(nw.name)} of the ${['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'][nw.gen] || nw.gen + 'th'} generation of House ${esc(g.state.dynasty.name)} is crowned.${regency ? ' Being but a child, the new sovereign shall rule through a regency council until coming of age.' : ''}</p>
        <div class="modal-actions"><button class="btn btn-gold" data-close="ok">Long live the ${nw.sex === 'M' ? 'King' : 'Queen'}!</button></div></div>`;
      await this.modal(html);
    },
    async showVacancy(role) {
      const g = this.g;
      if (g.state.council[role] && g.alive(g.ch(g.state.council[role]))) return;
      await this.showAppoint(role, true);
    },
    async showAppoint(role, forced) {
      const g = this.g, R = D.COUNCIL_ROLES[role];
      const prev = g.ch(g.state.council[role]);
      const vacant = !prev || !g.alive(prev);
      if (!vacant && g.state.actions < 1) { this.toast('Replacing a councillor takes a royal action.', true); return; }
      const cands = g.councilCandidates(role);
      const html = `${this.sceneHeader('court')}<div class="modal-body"><h2>Appoint a ${R.name}</h2><p class="muted" style="text-align:center">${R.desc} Key skill: <b>${R.stat.toUpperCase()}</b>.${vacant ? '' : ' (Costs 1 royal action)'}</p>
        <div class="cand-list">${cands.map(c => `<button class="choice" data-close="${c.id}"><div class="card-row" style="align-items:center">${this.portrait(c)}<div><b>${esc(c.name)}</b>${c.dynasty === g.state.dynasty.name ? ' <span class="muted">(of your house)</span>' : ` <span class="muted">of House ${esc(c.dynasty)}</span>`} — age ${g.age(c)}<span class="tip">${R.stat.toUpperCase()} ${g.stat(c, R.stat)} · ${c.traits.map(t => D.TRAITS[t].name).join(', ') || 'no notable traits'}</span></div></div></button>`).join('')}</div>
        <div class="modal-actions">${forced ? '' : '<button class="btn" data-close="">Cancel</button>'}</div></div>`;
      const id = await this.modal(html);
      if (id) { const r = g.appoint(role, +id); if (r.ok === false) this.toast(r.msg, true); else this.toast(`${g.ch(+id).name} is now ${R.name}.`); this.refresh(); }
    },
    async showForeignMatch(cid) {
      const g = this.g, c = g.ch(cid);
      const cands = g.foreignCandidates(cid);
      if (!cands.length) { this.toast('No court will treat with you now.', true); return; }
      const html = `${this.sceneHeader('diplomacy')}<div class="modal-body"><h2>A Royal Match for ${esc(c.name)}</h2>
        <p class="muted" style="text-align:center">${c.sex === 'F' && g.ruler().id !== c.id && (!g.heir() || g.heir().id !== c.id) ? `${esc(c.name)} will leave for her husband's court; relations improve greatly.` : 'The spouse will join your court; relations improve.'}</p>
        <div class="cand-list">${cands.map(x => `<button class="choice" data-close="${x.char.id}" ${g.rel(x.fid) < -10 ? 'disabled' : ''}><div class="card-row" style="align-items:center">${this.portrait(x.char)}<div><b>${esc(x.char.name)}</b> of ${esc(g.state.factions[x.fid].name)} — age ${g.age(x.char)}<span class="tip">${x.char.traits.map(t => D.TRAITS[t].name).join(', ') || 'no notable traits'} · DIP ${g.stat(x.char, 'dip')} MAR ${g.stat(x.char, 'mar')} STW ${g.stat(x.char, 'stw')} INT ${g.stat(x.char, 'int')} · relations ${g.rel(x.fid)}</span></div></div></button>`).join('')}</div>
        <div class="modal-actions"><button class="btn" data-close="">Cancel</button></div></div>`;
      const id = await this.modal(html);
      if (id) { const r = g.foreignMatch(cid, +id); if (r.ok === false) this.toast(r.msg, true); else this.toast(r.msg); this.refresh(); }
    },
    async showPeaceOffer(item) {
      const g = this.g, f = g.state.factions[item.fid];
      if (!f.alive || !g.atWar(g.state.player, f.id)) return;
      const ok = await this.confirm('Envoys Seek Peace', `${esc(f.name)} sends envoys under a white flag, proposing an end to the war${item.pay ? ` and offering <b>${item.pay} gold</b> in reparations` : ''}.`, 'diplomacy', 'Accept peace', 'Reject — the war goes on');
      if (ok) { g.makePeace(g.state.player, f.id); if (item.pay) { g.player().res.gold += item.pay; f.res.gold -= item.pay; } g.player().prestige += 10; this.toast('Peace is signed.'); }
      else this.toast('The envoys are sent away.');
    },
    async showVictory(item) {
      const g = this.g;
      const texts = {
        conquest: 'From sea to sea the land bows to one crown. The banners of your house fly over every great hall, and the chroniclers name you the unifier of the realm.',
        accord: 'Not by the sword but by the quill and the oath have you bound the kingdoms together. The princes of the realm hail you High Sovereign by common accord.',
        dynasty: 'Four generations have worn your crown. The blood of the founder flows in the veins of kings, and House ' + esc(g.state.dynasty.name) + ' is now an ancient and venerable line.',
        golden: 'Five years of peace, plenty and order. Minstrels sing of a golden age, and in later centuries men will look back upon your reign with longing.',
        cathedral: 'The great spire pierces the clouds. Pilgrims weep at the beauty of the rose windows, and your name is carved into stone that will outlast empires.',
      };
      const r = await this.modal(`${this.sceneHeader('victory')}<div class="modal-body"><h2>${esc(item.name)}</h2><p class="story">${texts[item.kind]}</p><p style="text-align:center;font-family:var(--font-head)">Score: ${g.score()}</p><div class="modal-actions"><button class="btn btn-gold" data-close="cont">Continue the Reign</button><button class="btn" data-close="new">Begin Anew</button></div></div>`);
      if (r === 'new') this.emitNew && this.emitNew();
    },
    async showDefeat(item) {
      const g = this.g;
      const texts = {
        extinct: `The last of House ${esc(g.state.dynasty.name)} has gone to the grave with no heir to take up the crown. Rival claimants tear the realm apart, and your dynasty fades into a footnote of history.`,
        conquered: 'Your last castle has fallen. The banners of your house are trampled in the mud and your name is struck from the rolls of kings.',
        overthrown: 'The barons have taken the crown. Your house is cast down, its lands divided among the victors.',
      };
      g.state.gameOver = { type: 'defeat', reason: item.reason };
      const r = await this.modal(`${this.sceneHeader('defeat')}<div class="modal-body"><h2>The End of a Dynasty</h2><p class="story">${texts[item.reason] || texts.conquered}</p><p style="text-align:center;font-family:var(--font-head)">Final score: ${g.score()} · ${g.state.turn} years · ${g.state.dynasty.rulers.length} rulers</p><div class="modal-actions"><button class="btn btn-gold" data-close="new">Begin Anew</button><button class="btn" data-close="title">Title Screen</button></div></div>`);
      if (r === 'new') this.emitNew && this.emitNew(); else this.emitTitle && this.emitTitle();
      return 'stop';
    },
    showHowTo() {
      return this.modal(`${this.sceneHeader('court', 7)}<div class="modal-body howto"><h2>The Art of Rule</h2>
        <p class="story">Each turn is one year of your reign. Govern wisely, and your house may endure for generations.</p>
        <h4>The Realm</h4><ul><li>Provinces yield <b>gold, food, timber, stone</b> and <b>manpower</b>. Raise buildings (only one per province each year) to improve them.</li><li>Higher taxes bring gold but stir <b>unrest</b>. Above ~70 unrest, peasants revolt.</li><li>Your people and soldiers eat. If food runs out, famine strikes.</li><li><b>Royal actions</b> (stars, top right) are spent on decrees, diplomacy, schemes, marriages and the Cathedral. A capable Chancellor and high prestige grant more.</li></ul>
        <h4>War</h4><ul><li>Select an army banner, then click a highlighted neighbouring province. Armies march twice per year; an attack ends their march.</li><li>Neutral free lords may be attacked any time. Rival kingdoms must first be at war with you.</li><li>Battles weigh numbers, experience, the commander's martial skill, terrain and walls. The sovereign may lead in person — glory, or death.</li></ul>
        <h4>Dynasty</h4><ul><li>Your ruler ages, sickens and dies. The heir follows primogeniture unless you name another child heir.</li><li>Marry your kin to produce heirs and win allies. Set the education of children aged 6–15; at 16 they gain skills and traits.</li><li>If no heir remains when your ruler dies, your dynasty ends.</li></ul>
        <h4>Paths to Victory</h4><ul><li><b>Conquest</b> — rule 75% of all provinces.</li><li><b>High King by Accord</b> — ally every surviving realm with 400 prestige.</li><li><b>Ancient Bloodline</b> — crown a 4th-generation descendant.</li><li><b>Golden Age</b> — 5 consecutive years of high stability, wealth and development.</li><li><b>Eternal Legacy</b> — complete the Great Cathedral.</li></ul>
        <div class="modal-actions"><button class="btn btn-gold" data-close="ok">To the throne</button></div></div>`, 'wide');
    },

    async processQueue() {
      const g = this.g;
      while (g.queue.length) {
        const item = g.queue.shift();
        let r;
        switch (item.type) {
          case 'event': await this.showEvent(item); break;
          case 'battle': if (item.from != null) { this.map.battleEffect(item.report.pid); } this.map.focusOn(item.report.pid); await this.wait(300); await this.showBattle(item.report); break;
          case 'notice': if (item.pid != null) this.map.focusOn(item.pid); await this.notice(item.title, esc(item.text), item.scene, item.portrait, item.shield); break;
          case 'succession': await this.showSuccession(item); break;
          case 'vacancy': await this.showVacancy(item.role); break;
          case 'peaceOffer': await this.showPeaceOffer(item); break;
          case 'victory': await this.showVictory(item); break;
          case 'defeat': r = await this.showDefeat(item); g.queue = []; return 'stop';
        }
        this.map.dirtyOwners = true;
        this.refresh();
        if (g.state.gameOver && g.state.gameOver.type === 'defeat' && !g.queue.some(q => q.type === 'defeat')) g.queue.push({ type: 'defeat', reason: g.state.gameOver.reason });
      }
    },
  };
  G.UI = UI;
})(window);
