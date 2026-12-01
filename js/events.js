// Random & triggered narrative events.
(function (G) {
  const D = G.D, R = G.R;
  const E = {};
  // ---- helpers ----
  const P = g => g.player();
  const res = (g, o) => { const f = P(g); for (const k in o) f.res[k] = Math.max(0, (f.res[k] || 0) + o[k]); };
  const stab = (g, n) => { const f = P(g); f.stability = G.clamp(f.stability + n, 0, 100); };
  const prest = (g, n) => { const f = P(g); f.prestige = Math.max(0, f.prestige + n); };
  const unrestAll = (g, n) => g.provincesOf(g.state.player).forEach(p => p.unrest = G.clamp(p.unrest + n, 0, 100));
  const pname = (g, pid) => g.world.provinces[pid].name;
  const ruler = g => g.ruler();
  const rn = g => g.fullName(g.ruler());
  const check = (g, val, base = 0.3) => R.chance(G.clamp(base + val * 0.035, 0.05, 0.95));
  const randOwn = (g, filt) => { const l = g.provincesOf(g.state.player).filter(p => !filt || filt(p, g.world.provinces[p.id])); return l.length ? R.pick(l) : null; };
  const pct = (g, val, base = 0.3) => Math.round(G.clamp(base + val * 0.035, 0.05, 0.95) * 100) + '%';
  const has = (g, c) => g.afford(c);
  const cName = (g, role) => { const c = g.ch(g.state.council[role]); return c && g.alive(c) ? c.name : null; };

  const L = [];
  const def = e => { L.push(e); E[e.id] = e; };

  def({ id: 'harvest_good', title: 'A Bountiful Harvest', scene: 'harvest', weight: 6,
    text: g => `The granaries of ${P(g).name} groan beneath the weight of the finest harvest in living memory. Farmers sing in the fields and the bakers cannot keep pace. Your steward asks how the bounty should be used.`,
    choices: g => [
      { text: 'Fill the royal granaries.', tip: '+150 food', effect: () => { res(g, { food: 150 }); g.addMod('golden_harvest', 'Golden Harvest', 1, '+30% food'); } },
      { text: 'Sell the surplus to foreign merchants.', tip: '+120 gold', effect: () => res(g, { gold: 120 }) },
      { text: 'Declare a harvest feast for all.', tip: '+8 stability, −10 unrest, +40 food', effect: () => { stab(g, 8); unrestAll(g, -10); res(g, { food: 40 }); } },
    ] });

  def({ id: 'harvest_bad', title: 'Blight upon the Fields', scene: 'storm', weight: 5,
    text: g => `A cold, wet summer has rotted the wheat in the ear. The reeves report half the harvest lost. Hungry eyes turn toward the castle.`,
    choices: g => [
      { text: 'Open the royal granaries.', tip: '−100 food, −5 unrest', effect: () => { res(g, { food: -100 }); unrestAll(g, -5); g.addMod('bad_harvest', 'Blighted Harvest', 1, '−40% food'); } },
      { text: 'Buy grain from abroad.', tip: '−110 gold', disabled: !has(g, { gold: 110 }), effect: () => res(g, { gold: -110, food: 60 }) },
      { text: 'The people must endure.', tip: 'Blighted harvest, +12 unrest', effect: () => { g.addMod('bad_harvest', 'Blighted Harvest', 1, '−40% food'); unrestAll(g, 12); } },
    ] });

  def({ id: 'plague', title: 'The Pestilence', scene: 'plague', weight: g => g.state.turn > 5 ? 3 : 0, cond: g => !g.hasMod('plague'),
    text: g => `Ships from distant ports have brought more than silks. Black swellings, fever and death spread through ${pname(g, g.player().capital)}. The physicians speak of miasma; the priests speak of sin.`,
    choices: g => [
      { text: 'Seal the cities and burn the dead.', tip: '−90 gold. Plague lasts 1 year.', disabled: !has(g, { gold: 90 }), effect: () => { res(g, { gold: -90 }); g.addMod('plague', 'The Pestilence', 1, 'Pop. falls, unrest rises'); } },
      { text: 'Order processions and prayer.', tip: `Chaplain check (${pct(g, g.councilStat('chaplain'), 0.25)}): plague ends quickly, otherwise lasts 3 years`, effect: () => { if (check(g, g.councilStat('chaplain'), 0.25)) { stab(g, 5); return 'The sickness abates! The faithful proclaim a miracle.'; } g.addMod('plague', 'The Pestilence', 3, 'Pop. falls, unrest rises'); return 'The prayers go unanswered. The death carts roll on.'; } },
      { text: 'The court flees to the countryside.', tip: 'Plague for 2 years, −10 stability, the royal family is safe', effect: () => { g.addMod('plague', 'The Pestilence', 2, 'Pop. falls, unrest rises'); stab(g, -10); } },
    ] });

  def({ id: 'bandits', title: 'Outlaws in the Greenwood', scene: 'forest', weight: 5,
    setup: g => { const p = randOwn(g, (p, w) => ['forest', 'hills', 'marsh', 'mountains'].includes(w.terrain)) || randOwn(g); return p ? { pid: p.id } : null; },
    text: (g, c) => `A band of outlaws led by a charismatic rogue called ${R.pick(['Red Wat', 'Hob the Hood', 'Black Agnes', 'Gilbert Longknife'])} is robbing travellers and tax collectors in ${pname(g, c.pid)}. The locals half-admire him.`,
    choices: (g, c) => [
      { text: 'Send soldiers to hunt them down.', tip: '−150 manpower, −15 unrest there', effect: () => { res(g, { men: -150 }); const p = g.state.provinces[c.pid]; p.unrest = Math.max(0, p.unrest - 15); } },
      { text: 'Offer the outlaws a royal pardon to serve you.', tip: `Diplomacy check (${pct(g, g.stat(ruler(g), 'dip'))}): gain 300 veteran soldiers`, effect: () => { if (check(g, g.stat(ruler(g), 'dip'))) { const a = g.addArmy(g.state.player, c.pid, 300, null); a.xp = 1.5; return 'The outlaws kneel and swear fealty. A hardy company joins your host.'; } prest(g, -10); return 'The rogue laughs at your envoy and sends back his ears.'; } },
      { text: 'Ignore them.', tip: '+20 unrest there, −40 gold', effect: () => { const p = g.state.provinces[c.pid]; p.unrest = Math.min(100, p.unrest + 20); res(g, { gold: -40 }); } },
    ] });

  def({ id: 'merchants', title: 'The Merchant Guild', scene: 'court', weight: 4,
    text: g => `Wealthy burghers in fur-trimmed robes come before the throne. They seek a royal charter granting them the right to govern their own markets, and offer a generous loan in return.`,
    choices: g => [
      { text: 'Grant the charter.', tip: 'Free Market Town in your capital, −4 stability (the nobles grumble)', effect: () => { const p = g.state.provinces[g.player().capital]; if (p.buildings.market < 3) { p.buildings.market++; p.dev++; } stab(g, -4); } },
      { text: 'Accept the loan, but grant nothing.', tip: '+200 gold now, −80 gold for each of the next years… (they will remember)', effect: () => { res(g, { gold: 200 }); g.addMod('debt', 'Merchant Debt', 3, 'Interest paid yearly'); g.state.flags.debt = 3; } },
      { text: 'Tax their wealth instead.', tip: '+100 gold, +10 unrest in capital', effect: () => { res(g, { gold: 100 }); g.state.provinces[g.player().capital].unrest += 10; } },
    ] });

  def({ id: 'heretic', title: 'A Heretic Preacher', scene: 'crowd', weight: 3,
    setup: g => { const p = randOwn(g); return p ? { pid: p.id } : null; },
    text: (g, c) => `A barefoot preacher in ${pname(g, c.pid)} denounces the wealth of the Church and the sins of the crown. Crowds gather to hear him; the bishop demands his head.`,
    choices: (g, c) => [
      { text: 'Burn him as a heretic.', tip: '+5 stability, unrest there −10, ruler may become Cruel', effect: () => { stab(g, 5); g.state.provinces[c.pid].unrest = Math.max(0, g.state.provinces[c.pid].unrest - 10); if (R.chance(0.4)) { g.addTrait(ruler(g), 'cruel'); return 'The pyre burns. Some whisper that the sovereign has developed a taste for cruelty.'; } } },
      { text: 'Debate him publicly.', tip: `Diplomacy+Intrigue check (${pct(g, (g.stat(ruler(g), 'dip') + g.stat(ruler(g), 'int')) / 2)})`, effect: () => { if (check(g, (g.stat(ruler(g), 'dip') + g.stat(ruler(g), 'int')) / 2)) { prest(g, 25); if (R.chance(0.3)) g.addTrait(ruler(g), 'scholar'); return 'Your learned rebuttal leaves the preacher speechless. Your wisdom is the talk of the realm.'; } prest(g, -15); g.addMod('heresy', 'Spreading Heresy', 3, 'Unrest +10'); return 'The preacher twists your words. His following swells.'; } },
      { text: 'Tolerate him. Let men think freely.', tip: 'Heresy spreads (+10 unrest, 3 yrs); +60 gold from his followers', effect: () => { g.addMod('heresy', 'Spreading Heresy', 3, 'Unrest +10'); res(g, { gold: 60 }); if (R.chance(0.3)) g.addTrait(ruler(g), 'cynical'); } },
    ] });

  def({ id: 'comet', title: 'A Star with a Tail of Fire', scene: 'omen', weight: 2, once: true,
    text: g => `For seven nights a blazing comet has hung over ${P(g).name}. Astrologers argue over its meaning: some say it heralds the fall of kings; others that it crowns a new age of glory.`,
    choices: g => [
      { text: 'Proclaim it a sign of divine favour.', tip: 'Diplomacy check: +30 prestige, or −15 stability', effect: () => { if (check(g, g.stat(ruler(g), 'dip'), 0.4)) { prest(g, 30); return 'The people believe! Your name is spoken alongside the heavens.'; } stab(g, -15); return 'No one believes you. Fear spreads in the taverns.'; } },
      { text: 'Order penance and fasting.', tip: '−50 gold, +6 stability', effect: () => { res(g, { gold: -50 }); stab(g, 6); } },
      { text: 'Have the astrologers whipped for spreading fear.', tip: '+5 stability, −10 prestige', effect: () => { stab(g, 5); prest(g, -10); } },
    ] });

  def({ id: 'tournament', title: 'The Grand Tournament', scene: 'castle', weight: 3,
    text: g => `Knights from across the land beg leave to hold a great tournament in your honour. Banners, lances and ladies' favours — and perhaps a chance for ${rn(g)} to show their mettle in the lists.`,
    choices: g => [
      { text: 'Host it, and ride in the joust yourself!', tip: `Martial check (${pct(g, g.stat(ruler(g), 'mar'))}): glory or injury. −100 gold`, disabled: !has(g, { gold: 100 }) || g.age(ruler(g)) < 16, effect: () => { res(g, { gold: -100 }); const r = ruler(g); if (check(g, g.stat(r, 'mar'))) { prest(g, 50); g.addTrait(r, 'brave'); return `${r.name} unhorses champion after champion! The crowd roars your name.`; } if (R.chance(0.15)) { g.kill(r, 'from a lance through the visor at the royal tournament'); return 'A splintered lance… the sovereign falls and does not rise.'; } r.traits.push('wounded'); prest(g, 10); return 'A brutal fall leaves you wounded, though your courage is praised.'; } },
      { text: 'Host it as a spectator.', tip: '−100 gold, +25 prestige, +4 stability', disabled: !has(g, { gold: 100 }), effect: () => { res(g, { gold: -100 }); prest(g, 25); stab(g, 4); } },
      { text: 'There is no coin for frivolities.', tip: '−5 prestige', effect: () => prest(g, -5) },
    ] });

  def({ id: 'feud', title: 'A Baronial Feud', scene: 'war', weight: 4,
    setup: g => { const p = randOwn(g); return p ? { pid: p.id, a: R.pick(D.DYNASTY_NAMES), b: R.pick(D.DYNASTY_NAMES) } : null; },
    text: (g, c) => `Lord ${c.a} and Lord ${c.b} of ${pname(g, c.pid)} have come to blows over a disputed mill. Their retainers burn each other's fields and both demand royal justice.`,
    choices: (g, c) => [
      { text: `Side with Lord ${c.a}.`, tip: '+5 stability, +15 unrest in the province', effect: () => { stab(g, 5); g.state.provinces[c.pid].unrest += 15; } },
      { text: 'Hear both sides and judge fairly.', tip: `Stewardship check (${pct(g, g.stat(ruler(g), 'stw'))}): may become Just`, effect: () => { if (check(g, g.stat(ruler(g), 'stw'))) { stab(g, 8); g.addTrait(ruler(g), 'just'); return 'Your judgement is wise and both lords accept it. Men call you Just.'; } stab(g, -6); return 'Both lords leave the court insulted.'; } },
      { text: 'Seize the mill for the crown.', tip: '+80 gold, −8 stability', effect: () => { res(g, { gold: 80 }); stab(g, -8); } },
    ] });

  def({ id: 'embezzle', title: 'Missing Coin', scene: 'treasure', weight: 3, cond: g => !!cName(g, 'steward'),
    text: g => `Your spymaster lays ledgers before you. It appears your steward, ${cName(g, 'steward')}, has been skimming from the royal accounts — perhaps for years.`,
    choices: g => [
      { text: 'Dismiss and imprison the thief.', tip: 'Steward removed, +80 gold recovered', effect: () => { const c = g.ch(g.state.council.steward); g.kill(c, 'in a dungeon, forgotten'); g.state.council.steward = null; res(g, { gold: 80 }); g.queue.push({ type: 'vacancy', role: 'steward' }); } },
      { text: 'Demand repayment, but keep them in office.', tip: '+50 gold, steward loyalty −20', effect: () => { res(g, { gold: 50 }); g.ch(g.state.council.steward).loyalty -= 20; } },
      { text: 'Forgive them. Everyone steals a little.', tip: 'Steward becomes loyal (+25), −40 gold', effect: () => { const c = g.ch(g.state.council.steward); c.loyalty += 25; g.addTrait(c, 'greedy'); res(g, { gold: -40 }); } },
    ] });

  def({ id: 'foreign_plot', title: 'Foreign Spies Uncovered', scene: 'court', weight: g => g.councilStat('spymaster') > 6 ? 3 : 1,
    setup: g => { const l = g.state.factions.filter(f => f.alive && !f.isPlayer); return l.length ? { fid: R.pick(l).id } : null; },
    text: (g, c) => `Your spymaster has captured an agent of ${g.state.factions[c.fid].name} copying letters in the chancery. Under questioning he confesses to plotting unrest in your realm.`,
    choices: (g, c) => [
      { text: 'Expose the plot before all courts.', tip: '+15 prestige, −25 relations', effect: () => { prest(g, 15); g.addRel(c.fid, -25); } },
      { text: 'Turn him into a double agent.', tip: `Intrigue check (${pct(g, g.councilStat('spymaster'))}): steal secrets & gold`, effect: () => { if (check(g, g.councilStat('spymaster'))) { res(g, { gold: 120 }); return 'Your new double agent feeds you their secrets — and their gold.'; } g.addRel(c.fid, -10); return 'The agent escaped and fled home.'; } },
      { text: 'Quietly send him home as a gesture.', tip: '+20 relations', effect: () => g.addRel(c.fid, 20) },
    ] });

  def({ id: 'scholar', title: 'A Wandering Scholar', scene: 'church', weight: 3,
    text: g => `A scholar from distant universities, versed in Aristotle and the stars, seeks patronage at your court.`,
    choices: g => {
      const h = g.heir();
      return [
        { text: h ? `Engage him to tutor ${h.name}.` : 'Engage him as a royal tutor.', tip: '−60 gold, heir gains +2 to all skills', disabled: !has(g, { gold: 60 }) || !h, effect: () => { res(g, { gold: -60 }); for (const s of ['dip', 'mar', 'stw', 'int']) h.stats[s] += 2; if (R.chance(0.3)) g.addTrait(h, 'scholar'); } },
        { text: 'Let him study with the sovereign.', tip: '−60 gold, ruler gains Scholar', disabled: !has(g, { gold: 60 }), effect: () => { res(g, { gold: -60 }); g.addTrait(ruler(g), 'scholar'); } },
        { text: 'Send him on his way.', tip: 'Nothing happens', effect: () => {} },
      ];
    } });

  def({ id: 'relic', title: 'A Holy Relic', scene: 'church', weight: 2, once: true,
    text: g => `Monks digging foundations unearthed a reliquary said to hold the finger-bone of a saint. Pilgrims already gather.`,
    choices: g => [
      { text: 'Build a shrine to house it.', tip: '−60 stone, +30 prestige, −8 unrest everywhere', disabled: !has(g, { stone: 60 }), effect: () => { res(g, { stone: -60 }); prest(g, 30); unrestAll(g, -8); } },
      { text: 'Sell it to a foreign cathedral.', tip: '+220 gold, −15 prestige', effect: () => { res(g, { gold: 220 }); prest(g, -15); } },
      { text: 'Declare it a forgery.', tip: '+5 stability, ruler may become Cynical', effect: () => { stab(g, 5); if (R.chance(0.5)) g.addTrait(ruler(g), 'cynical'); } },
    ] });

  def({ id: 'drink', title: 'The Weight of the Crown', scene: 'feast', weight: g => P(g).stability < 45 || g.state.factions.some(f => f.alive && g.atWar(g.state.player, f.id)) ? 3 : 1, cond: g => !ruler(g).traits.includes('drunkard') && g.age(ruler(g)) >= 18,
    text: g => `Sleepless nights and endless petitions weigh upon ${rn(g)}. A goblet of strong wine each evening brings sweet forgetting…`,
    choices: g => [
      { text: 'Another goblet. And another.', tip: 'Ruler becomes a Drunkard, +5 stability (a merrier court)', effect: () => { g.addTrait(ruler(g), 'drunkard'); stab(g, 5); } },
      { text: 'Seek solace in prayer instead.', tip: 'Ruler may become Pious', effect: () => { if (R.chance(0.5)) g.addTrait(ruler(g), 'pious'); } },
      { text: 'Ride out hunting to clear the mind.', tip: 'Ruler may become Strong — or be injured', effect: () => { const r = ruler(g); if (R.chance(0.15)) { r.traits.push('wounded'); return 'A boar gores the royal leg!'; } if (R.chance(0.4)) g.addTrait(r, 'strong'); } },
    ] });

  def({ id: 'flood', title: 'The River Rises', scene: 'storm', weight: 3,
    setup: g => { const p = randOwn(g, (p, w) => ['marsh', 'coast', 'plains'].includes(w.terrain)); return p ? { pid: p.id } : null; },
    text: (g, c) => `Weeks of rain have burst the riverbanks in ${pname(g, c.pid)}. Villages are drowned and livestock swept to the sea.`,
    choices: (g, c) => [
      { text: 'Fund the rebuilding.', tip: '−80 gold, −60 timber', disabled: !has(g, { gold: 80, wood: 60 }), effect: () => res(g, { gold: -80, wood: -60 }) },
      { text: 'Build great dikes and drain the land.', tip: '−120 stone, −60 gold: +1 Farmsteads level', disabled: !has(g, { stone: 120, gold: 60 }), effect: () => { res(g, { stone: -120, gold: -60 }); const p = g.state.provinces[c.pid]; if (p.buildings.farm < 3) p.buildings.farm++; } },
      { text: 'Let the people fend for themselves.', tip: 'Population −15%, +15 unrest there', effect: () => { const p = g.state.provinces[c.pid]; p.pop *= 0.85; p.unrest += 15; } },
    ] });

  def({ id: 'mine', title: 'A Vein of Silver', scene: 'treasure', weight: 2,
    setup: g => { const p = randOwn(g, (p, w) => ['hills', 'mountains'].includes(w.terrain)); return p ? { pid: p.id } : null; },
    text: (g, c) => `Miners in ${pname(g, c.pid)} have struck a rich vein of silver! The find could fill your coffers — if properly worked.`,
    choices: (g, c) => [
      { text: 'Work it with royal miners.', tip: '+250 gold, +1 Quarry', effect: () => { res(g, { gold: 250 }); const p = g.state.provinces[c.pid]; if (p.buildings.quarry < 3) p.buildings.quarry++; } },
      { text: 'Grant it to the local lord.', tip: '+100 gold, +10 stability', effect: () => { res(g, { gold: 100 }); stab(g, 10); } },
    ] });

  def({ id: 'refugees', title: 'Refugees at the Border', scene: 'crowd', weight: g => g.state.factions.some(f => f.alive && !f.isPlayer && g.state.factions.some(o => o.alive && o.id !== f.id && g.atWar(f.id, o.id))) ? 4 : 1,
    setup: g => { const p = randOwn(g); return p ? { pid: p.id } : null; },
    text: (g, c) => `Ragged families fleeing war in neighbouring lands arrive at ${pname(g, c.pid)}, begging for shelter.`,
    choices: (g, c) => [
      { text: 'Welcome them.', tip: '+1.5k population there, +8 unrest, −40 food', effect: () => { const p = g.state.provinces[c.pid]; p.pop += 1.5; p.unrest += 8; res(g, { food: -40 }); } },
      { text: 'Welcome only the craftsmen.', tip: '+1 development there', effect: () => { g.state.provinces[c.pid].dev++; } },
      { text: 'Turn them away.', tip: 'Ruler may become Cruel', effect: () => { if (R.chance(0.35)) g.addTrait(ruler(g), 'cruel'); } },
    ] });

  def({ id: 'mercs', title: 'The Company of the Black Rose', scene: 'war', weight: g => g.state.factions.some(f => f.alive && g.atWar(g.state.player, f.id)) ? 5 : 2,
    text: g => `A captain of mercenaries presents himself — 500 seasoned sell-swords, veterans of a dozen wars, available for the right price.`,
    choices: g => [
      { text: 'Hire them.', tip: '−180 gold: gain 500 veteran soldiers at your capital', disabled: !has(g, { gold: 180 }), effect: () => { res(g, { gold: -180 }); const a = g.addArmy(g.state.player, g.player().capital, 500, null); a.xp = 2; } },
      { text: 'Haggle.', tip: `Stewardship check (${pct(g, g.stat(ruler(g), 'stw'))}): 500 for 100 gold`, disabled: !has(g, { gold: 100 }), effect: () => { if (check(g, g.stat(ruler(g), 'stw'))) { res(g, { gold: -100 }); const a = g.addArmy(g.state.player, g.player().capital, 500, null); a.xp = 2; return 'The captain grudgingly accepts your terms.'; } return 'Insulted, the company rides off to sell their swords elsewhere.'; } },
      { text: 'Send them away.', tip: '', effect: () => {} },
    ] });

  def({ id: 'marriage_offer', title: 'A Proposal of Marriage', scene: 'diplomacy', weight: 3,
    setup: g => {
      const single = g.dynastyMembers().filter(c => c.fid === g.state.player && !c.spouse && g.age(c) >= 16 && g.age(c) <= 40);
      const fs = g.state.factions.filter(f => f.alive && !f.isPlayer && !g.atWar(g.state.player, f.id));
      if (!single.length || !fs.length) return null;
      const c = R.pick(single), f = R.pick(fs);
      const sp = g.makeChar({ sex: c.sex === 'M' ? 'F' : 'M', born: g.state.year - G.clamp(g.age(c) + R.int(-5, 3), 16, 40), dynasty: f.dynasty, fid: f.id });
      return { cid: c.id, fid: f.id, sp: sp.id };
    },
    text: (g, c) => { const ch = g.ch(c.cid), sp = g.ch(c.sp), f = g.state.factions[c.fid]; return `Envoys from ${f.name} propose a union between ${ch.name} of your house and ${sp.name} of House ${f.dynasty}, ${sp.traits.length ? 'said to be ' + sp.traits.map(t => D.TRAITS[t].name.toLowerCase()).join(' and ') : 'of good repute'}.`; },
    portrait: (g, c) => c.sp,
    choices: (g, c) => [
      { text: 'Accept the match.', tip: '+30 relations, +10 prestige', effect: () => { const ch = g.ch(c.cid), sp = g.ch(c.sp); g.marry(ch, sp); if (ch.sex === 'M' || (g.heir() && g.heir().id === ch.id) || ruler(g).id === ch.id) sp.fid = g.state.player; else ch.fid = c.fid; g.addRel(c.fid, 30); prest(g, 10); g.log(`${ch.name} weds ${sp.name} of House ${sp.dynasty}.`, 'dynasty'); } },
      { text: 'Decline politely.', tip: '−10 relations', effect: () => g.addRel(c.fid, -10) },
    ] });

  def({ id: 'sibling_rivalry', title: 'Blood Against Blood', scene: 'court', weight: 2,
    setup: g => { const kids = ruler(g).children.map(id => g.ch(id)).filter(k => g.alive(k) && g.age(k) >= 12 && k.fid === g.state.player); return kids.length >= 2 ? { a: kids[0].id, b: kids[1].id } : null; },
    text: (g, c) => `${g.ch(c.a).name} and ${g.ch(c.b).name} have quarrelled bitterly — swords were drawn in the great hall before guards separated them.`,
    choices: (g, c) => [
      { text: `Take ${g.ch(c.a).name}'s side.`, tip: `${g.ch(c.b).name} becomes Ambitious`, effect: () => g.addTrait(g.ch(c.b), 'ambitious') },
      { text: `Take ${g.ch(c.b).name}'s side.`, tip: `${g.ch(c.a).name} becomes Ambitious`, effect: () => g.addTrait(g.ch(c.a), 'ambitious') },
      { text: 'Force them to reconcile.', tip: `Diplomacy check (${pct(g, g.stat(ruler(g), 'dip'))}): both become Content`, effect: () => { if (check(g, g.stat(ruler(g), 'dip'))) { g.addTrait(g.ch(c.a), 'content'); g.addTrait(g.ch(c.b), 'content'); return 'Grudgingly, they embrace. Peace returns to the family.'; } g.addTrait(g.ch(c.a), 'ambitious'); g.addTrait(g.ch(c.b), 'paranoid'); return 'They smile for the court — and sharpen their knives in private.'; } },
    ] });

  def({ id: 'assassin', title: 'A Knife in the Dark', scene: 'death', weight: g => g.state.turn > 3 ? 2 : 0,
    text: g => `In the dead of night an assassin slips past the guards into the royal bedchamber…`,
    choices: g => [
      { text: 'Trust in the Spymaster\'s watchfulness.', tip: `Intrigue check (${pct(g, g.councilStat('spymaster'), 0.45)})`, effect: () => {
        if (check(g, g.councilStat('spymaster'), 0.45)) { prest(g, 10); return 'The assassin is seized moments before striking. Under torture, he names no master.'; }
        const r = ruler(g);
        if (R.chance(0.3)) { g.kill(r, 'stabbed by an assassin in the night'); return 'The blade finds its mark. The sovereign is dead.'; }
        r.traits.push('wounded'); g.addTrait(r, 'paranoid'); return 'You fight off the killer but are badly wounded — and now trust no one.'; } },
      { text: 'Fight!', tip: `Martial check (${pct(g, g.stat(ruler(g), 'mar'), 0.35)})`, effect: () => {
        const r = ruler(g);
        if (check(g, g.stat(r, 'mar'), 0.35)) { g.addTrait(r, 'brave'); prest(g, 20); return 'You wrest the dagger away and slay the assassin with it!'; }
        if (R.chance(0.35)) { g.kill(r, 'stabbed by an assassin in the night'); return 'The struggle is brief. The sovereign is dead.'; }
        r.traits.push('wounded'); return 'You survive, barely, bleeding from many wounds.'; } },
    ] });

  def({ id: 'petition', title: 'The Peasants\' Petition', scene: 'crowd', weight: g => g.state.tax >= 2 ? 6 : 1,
    text: g => `Thousands of peasants march on the capital bearing a petition: lower the taxes, or they will refuse to pay them at all.`,
    choices: g => [
      { text: 'Lower taxes to Lenient.', tip: 'Tax becomes Lenient, +5 stability, −15 unrest', effect: () => { g.state.tax = 0; stab(g, 5); unrestAll(g, -15); } },
      { text: 'Refuse, but receive their leaders.', tip: '+10 unrest', effect: () => unrestAll(g, 10) },
      { text: 'Hang the ringleaders.', tip: '−5 unrest, −10 stability, ruler may become a Tyrant', effect: () => { unrestAll(g, -5); stab(g, -10); if (R.chance(0.5)) g.addTrait(ruler(g), 'tyrant'); } },
    ] });

  def({ id: 'tithe', title: 'The Church Demands Its Due', scene: 'church', weight: 3,
    text: g => `The Archbishop insists the crown pay a tithe for the building of new abbeys, reminding you that kings who neglect God tend to have short reigns.`,
    choices: g => [
      { text: 'Pay the tithe.', tip: '−100 gold, +6 stability, +10 prestige', disabled: !has(g, { gold: 100 }), effect: () => { res(g, { gold: -100 }); stab(g, 6); prest(g, 10); } },
      { text: 'Pay in stone instead.', tip: '−100 stone, +4 stability', disabled: !has(g, { stone: 100 }), effect: () => { res(g, { stone: -100 }); stab(g, 4); } },
      { text: 'Refuse. The crown answers to no bishop.', tip: '−8 stability, ruler may become Cynical', effect: () => { stab(g, -8); if (R.chance(0.5)) g.addTrait(ruler(g), 'cynical'); } },
    ] });

  def({ id: 'fire', title: 'Fire in the City', scene: 'fire', weight: 2,
    text: g => `A baker's oven has set ${pname(g, g.player().capital)} ablaze. Timber houses go up like kindling and the night sky glows red.`,
    choices: g => [
      { text: 'Rebuild in timber, quickly.', tip: '−120 timber', disabled: !has(g, { wood: 120 }), effect: () => res(g, { wood: -120 }) },
      { text: 'Rebuild in stone, grandly.', tip: '−150 stone, −80 gold: +1 development', disabled: !has(g, { stone: 150, gold: 80 }), effect: () => { res(g, { stone: -150, gold: -80 }); g.state.provinces[g.player().capital].dev++; } },
      { text: 'Let the burghers rebuild themselves.', tip: 'Capital loses 15% population and 1 development', effect: () => { const p = g.state.provinces[g.player().capital]; p.pop *= 0.85; p.dev = Math.max(1, p.dev - 1); } },
    ] });

  def({ id: 'winter', title: 'The Long Winter', scene: 'winter', weight: 3,
    text: g => `Snow falls in October and does not melt until April. Wolves come down from the hills; the old and the poor freeze in their hovels.`,
    choices: g => [
      { text: 'Distribute firewood from royal forests.', tip: '−120 timber', disabled: !has(g, { wood: 120 }), effect: () => res(g, { wood: -120 }) },
      { text: 'Distribute bread from the granaries.', tip: '−100 food', disabled: !has(g, { food: 100 }), effect: () => res(g, { food: -100 }) },
      { text: 'Every household for itself.', tip: '+12 unrest, population −5%', effect: () => { unrestAll(g, 12); g.provincesOf(g.state.player).forEach(p => p.pop *= 0.95); } },
    ] });

  def({ id: 'knight', title: 'A Rising Star', scene: 'castle', weight: 3,
    setup: g => ({ cid: g.makeNoble('marshal').id }),
    portrait: (g, c) => c.cid,
    text: (g, c) => `A young knight, ${g.ch(c.cid).name}, has distinguished themself in border skirmishes. The soldiers already sing of their deeds.`,
    choices: (g, c) => [
      { text: 'Knight them and grant a command.', tip: 'Assign as commander of your largest army without one; +5 prestige', effect: () => { const ch = g.ch(c.cid); ch.fid = g.state.player; const a = g.state.armies.filter(x => x.owner === g.state.player).sort((x, y) => y.size - x.size).find(x => !x.commander || !g.alive(g.ch(x.commander))) || g.state.armies.find(x => x.owner === g.state.player); if (a) a.commander = ch.id; prest(g, 5); } },
      { text: 'Make them your Marshal.', tip: 'Replace your current Marshal', effect: () => { const ch = g.ch(c.cid); ch.fid = g.state.player; g.state.council.marshal = ch.id; } },
      { text: 'Glory belongs to the crown alone.', tip: '', effect: () => {} },
    ] });

  def({ id: 'ambitious_councillor', title: 'An Ambitious Councillor', scene: 'court', weight: 3,
    setup: g => { const roles = Object.keys(g.state.council).filter(r => { const c = g.ch(g.state.council[r]); return c && g.alive(c) && g.loyalty(c) < 50; }); if (!roles.length) return null; const r = R.pick(roles); return { role: r, cid: g.state.council[r] }; },
    portrait: (g, c) => c.cid,
    text: (g, c) => `Your ${D.COUNCIL_ROLES[c.role].name}, ${g.ch(c.cid).name}, demands lands and titles befitting their service, hinting that other courts would value them more.`,
    choices: (g, c) => [
      { text: 'Grant them a fief.', tip: '−1 development in a province, loyalty +30', effect: () => { const p = randOwn(g, p => p.dev > 1); if (p) p.dev--; g.ch(c.cid).loyalty += 30; } },
      { text: 'Pay them off.', tip: '−80 gold, loyalty +15', disabled: !has(g, { gold: 80 }), effect: () => { res(g, { gold: -80 }); g.ch(c.cid).loyalty += 15; } },
      { text: 'Remind them who wears the crown.', tip: `Intrigue check (${pct(g, g.stat(ruler(g), 'int'))}), or they turn traitor`, effect: () => { if (check(g, g.stat(ruler(g), 'int'))) { g.addTrait(g.ch(c.cid), 'content'); return 'Cowed, they bow low and speak no more of it.'; } const ch = g.ch(c.cid); g.state.council[c.role] = null; ch.fid = null; g.queue.push({ type: 'vacancy', role: c.role }); stab(g, -8); return `${ch.name} flees the court with secrets in their saddlebags.`; } },
    ] });

  def({ id: 'skirmish', title: 'Blood on the Border', scene: 'war', weight: 3,
    setup: g => { const n = g.neighborsOf(g.state.player).filter(o => o >= 0 && !g.atWar(g.state.player, o)); return n.length ? { fid: R.pick(n) } : null; },
    text: (g, c) => `Soldiers of ${g.state.factions[c.fid].name} have raided a village across your border, killing the reeve and driving off cattle.`,
    choices: (g, c) => [
      { text: 'Retaliate in kind.', tip: '+10 prestige, −20 relations, +60 gold plunder', effect: () => { prest(g, 10); g.addRel(c.fid, -20); res(g, { gold: 60 }); } },
      { text: 'Demand reparations.', tip: `Diplomacy check (${pct(g, g.councilStat('chancellor'))}): +100 gold`, effect: () => { if (check(g, g.councilStat('chancellor'))) { res(g, { gold: 100 }); return 'They pay, with apologies.'; } g.addRel(c.fid, -10); prest(g, -5); return 'They laugh at your envoy.'; } },
      { text: 'Let it pass for the sake of peace.', tip: '−10 prestige, +10 relations', effect: () => { prest(g, -10); g.addRel(c.fid, 10); } },
    ] });

  def({ id: 'midlife', title: 'A Sovereign\'s Reflection', scene: 'church', weight: 2,
    cond: g => g.age(ruler(g)) >= 38 && !g.state.flags['midlife_' + ruler(g).id],
    setup: g => { g.state.flags['midlife_' + ruler(g).id] = true; return {}; },
    text: g => `${rn(g)} has passed the middle of life's road. Gazing from the battlements at dusk, they wonder how history will remember them.`,
    choices: g => [
      { text: '"As a builder of great works."', tip: 'Gain Builder', effect: () => g.addTrait(ruler(g), 'builder') },
      { text: '"As a just and gentle lord."', tip: 'Gain Just; may become Beloved', effect: () => { g.addTrait(ruler(g), 'just'); if (P(g).stability > 60) g.addTrait(ruler(g), 'beloved'); } },
      { text: '"As a conqueror."', tip: 'Gain Ambitious, +2 martial', effect: () => { g.addTrait(ruler(g), 'ambitious'); ruler(g).stats.mar += 2; } },
      { text: '"As a servant of God."', tip: 'Gain Pious', effect: () => g.addTrait(ruler(g), 'pious') },
    ] });

  def({ id: 'witch', title: 'Whispers of Witchcraft', scene: 'fire', weight: 2,
    setup: g => { const p = randOwn(g); return p ? { pid: p.id } : null; },
    text: (g, c) => `In ${pname(g, c.pid)} a midwife is accused of witchcraft after a sickness took the village children. A mob gathers with torches.`,
    choices: (g, c) => [
      { text: 'Let the mob have its way.', tip: '−10 unrest there, ruler may become Cruel', effect: () => { g.state.provinces[c.pid].unrest -= 10; if (R.chance(0.3)) g.addTrait(ruler(g), 'cruel'); } },
      { text: 'Hold a proper trial.', tip: `Stewardship check (${pct(g, g.stat(ruler(g), 'stw'))})`, effect: () => { if (check(g, g.stat(ruler(g), 'stw'))) { stab(g, 4); g.addTrait(ruler(g), 'just'); return 'The trial proves her innocence; the true cause — a fouled well — is found.'; } g.state.provinces[c.pid].unrest += 10; return 'The trial satisfies no one.'; } },
      { text: 'Bring her to court as royal physician.', tip: 'Ruler health improves; −5 stability', effect: () => { ruler(g).health += 2; g.removeTrait(ruler(g), 'ill'); stab(g, -5); } },
    ] });

  def({ id: 'hoard', title: 'The Buried Hoard', scene: 'treasure', weight: 2,
    text: g => `A ploughman's blade struck metal: an ancient hoard of gold coins and jewelled torcs, buried by some forgotten king.`,
    choices: g => [
      { text: 'Claim it for the crown.', tip: '+180 gold', effect: () => res(g, { gold: 180 }) },
      { text: 'Reward the ploughman generously.', tip: '+100 gold, +5 stability, −5 unrest', effect: () => { res(g, { gold: 100 }); stab(g, 5); unrestAll(g, -5); } },
    ] });

  def({ id: 'pilgrims', title: 'Pilgrims Flock to the Cathedral', scene: 'church', weight: g => g.state.cathedral > 0 ? 4 : 0,
    text: g => `News of your great cathedral spreads across the land. Pilgrims arrive in their thousands, filling the inns and the offering boxes.`,
    choices: g => [
      { text: 'Welcome them.', tip: `+${60 * g.state.cathedral} gold, +10 prestige`, effect: () => { res(g, { gold: 60 * g.state.cathedral }); prest(g, 10); } },
      { text: 'Charge a toll at the gates.', tip: `+${110 * g.state.cathedral} gold, −5 stability`, effect: () => { res(g, { gold: 110 * g.state.cathedral }); stab(g, -5); } },
    ] });

  def({ id: 'artists', title: 'A Flowering of the Arts', scene: 'feast', weight: g => P(g).stability > 70 ? 3 : 0,
    text: g => `Peace and prosperity have drawn poets, painters and illuminators to your court. They seek royal patronage.`,
    choices: g => [
      { text: 'Become their patron.', tip: '−100 gold, +40 prestige', disabled: !has(g, { gold: 100 }), effect: () => { res(g, { gold: -100 }); prest(g, 40); } },
      { text: 'Commission a royal portrait.', tip: '−50 gold, +15 prestige', disabled: !has(g, { gold: 50 }), effect: () => { res(g, { gold: -50 }); prest(g, 15); } },
      { text: 'Idle dreamers. Send them away.', tip: '', effect: () => {} },
    ] });

  def({ id: 'ruler_child_genius', title: 'A Prodigy', scene: 'court', weight: 2,
    setup: g => { const k = g.dynastyMembers().filter(c => c.fid === g.state.player && g.age(c) >= 6 && g.age(c) < 16 && !c.traits.includes('genius')); return k.length ? { cid: R.pick(k).id } : null; },
    portrait: (g, c) => c.cid,
    text: (g, c) => `Tutors report that young ${g.ch(c.cid).name} reads Latin at eight and corrects the court astronomer's calculations.`,
    choices: (g, c) => [
      { text: 'Bring the finest masters from abroad.', tip: '−120 gold: chance to become a Genius', disabled: !has(g, { gold: 120 }), effect: () => { res(g, { gold: -120 }); if (R.chance(0.5)) { g.addTrait(g.ch(c.cid), 'genius'); return 'The child flourishes into a true genius!'; } g.addTrait(g.ch(c.cid), 'scholar'); return 'The child becomes a fine scholar.'; } },
      { text: 'Encourage their studies modestly.', tip: '+2 stewardship and diplomacy', effect: () => { const ch = g.ch(c.cid); ch.stats.stw += 2; ch.stats.dip += 2; } },
    ] });

  def({ id: 'border_lord', title: 'A Lord Seeks Your Protection', scene: 'diplomacy', weight: 2,
    setup: g => { const st = g.state; const opts = st.provinces.filter(p => p.owner === -1 && g.world.provinces[p.id].neighbors.some(n => st.provinces[n].owner === st.player) && !st.armies.some(a => a.prov === p.id && a.owner === -1)); return opts.length ? { pid: R.pick(opts).id } : null; },
    text: (g, c) => `The free lord of ${pname(g, c.pid)}, fearing the ambitions of greater neighbours, offers to swear fealty to your crown in exchange for protection and gold.`,
    choices: (g, c) => [
      { text: 'Accept their homage.', tip: '−150 gold: annex the province peacefully', disabled: !has(g, { gold: 150 }), effect: () => { res(g, { gold: -150 }); const p = g.state.provinces[c.pid]; p.owner = g.state.player; p.conquered = 2; p.garrison = g.garrisonCap(p) * 0.5; prest(g, 10); g.emit('owners'); g.log(`${pname(g, c.pid)} swears fealty to the crown.`, 'major'); } },
      { text: 'Decline.', tip: '', effect: () => {} },
    ] });

  def({ id: 'spouse_scheme', title: 'The Consort\'s Ambitions', scene: 'court', weight: 2,
    setup: g => { const sp = g.ch(ruler(g).spouse); return sp && g.alive(sp) && sp.traits.some(t => ['ambitious', 'schemer'].includes(t)) ? { cid: sp.id } : null; },
    portrait: (g, c) => c.cid,
    text: (g, c) => `Your consort, ${g.ch(c.cid).name}, has been meeting secretly with your councillors. Some say they seek a greater share of power.`,
    choices: (g, c) => [
      { text: 'Give them a seat on the council.', tip: 'Consort becomes Chancellor', effect: () => { g.state.council.chancellor = c.cid; } },
      { text: 'Confine them to their chambers.', tip: '−5 stability; consort becomes Paranoid', effect: () => { stab(g, -5); g.addTrait(g.ch(c.cid), 'paranoid'); } },
    ] });

  def({ id: 'embassy', title: 'An Embassy from Afar', scene: 'sea', weight: 2, once: true,
    text: g => `Strange ships arrive bearing envoys from a distant eastern empire, with silks, spices and an offer of trade.`,
    choices: g => [
      { text: 'Open a trade route.', tip: '+1 development in your coastal provinces', effect: () => { g.provincesOf(g.state.player).filter(p => g.world.provinces[p.id].coastal).forEach(p => p.dev++); } },
      { text: 'Accept their gifts and send them home.', tip: '+150 gold, +10 prestige', effect: () => { res(g, { gold: 150 }); prest(g, 10); } },
    ] });

  // -------- triggered events --------
  def({ id: 'pretender', title: 'A Pretender to the Throne', scene: 'war', weight: 0, trigger: true,
    portrait: (g, c) => c.cid,
    text: (g, c) => `${g.ch(c.cid).name}, ambitious kin of the new sovereign, claims that the crown is rightfully theirs. Disaffected barons rally to the pretender's banner.`,
    choices: (g, c) => [
      { text: 'Buy their loyalty with gold and lands.', tip: '−200 gold; they become Content', disabled: !has(g, { gold: 200 }), effect: () => { res(g, { gold: -200 }); g.addTrait(g.ch(c.cid), 'content'); g.ch(c.cid).loyalty = 80; } },
      { text: 'Seize and imprison the pretender.', tip: `Intrigue check (${pct(g, g.councilStat('spymaster'), 0.4)}), or civil war`, effect: () => { const ch = g.ch(c.cid); if (check(g, g.councilStat('spymaster'), 0.4)) { ch.fid = null; ch.prisoner = true; stab(g, -5); return `${ch.name} is dragged to the tower in chains.`; } return E.pretender._war(g, ch); } },
      { text: 'Let them come. We shall settle this in blood.', tip: 'Rebel armies rise; the pretender leaves your court', effect: () => E.pretender._war(g, g.ch(c.cid)) },
    ] });
  E.pretender._war = (g, ch) => {
    ch.fid = null;
    const own = g.provincesOf(g.state.player).filter(p => p.id !== g.player().capital);
    const n = Math.min(2, own.length);
    R.shuffle(own).slice(0, n).forEach(p => { const a = g.addArmy(-1, p.id, Math.round(400 + p.pop * 40), ch.id); a.xp = 1; });
    stab(g, -10);
    g.log(`Civil war! ${ch.name} raises the banner of rebellion.`, 'bad');
    return `${ch.name} flees to raise an army. Rebel hosts gather in the provinces!`;
  };

  def({ id: 'coup', title: 'The Barons Revolt', scene: 'fire', weight: 0, trigger: true,
    text: g => `The realm has descended into chaos. The great barons, led by your own councillors, march on the palace demanding that ${rn(g)} abdicate.`,
    choices: g => {
      const h = g.heir();
      return [
        { text: h ? `Abdicate in favour of ${h.name}.` : 'Abdicate… (there is no heir!)', tip: h ? 'Your heir takes the throne; stability resets to 40' : 'Your dynasty will lose the throne', effect: () => { const r = ruler(g); if (!h) { g.state.gameOver = { type: 'defeat', reason: 'overthrown' }; g.queue.push({ type: 'defeat', reason: 'overthrown' }); return; } r.abdicated = true; r.epithet = g.epithetFor(r) || 'the Unready'; g.crown(P(g), h); r.fid = g.state.player; P(g).stability = 40; g.log(`${r.name} abdicates. ${g.fullName(h)} is crowned.`, 'major'); g.state.flags.collapse = 0; } },
        { text: 'Never! Crush the traitors!', tip: 'Large rebel armies rise across the realm', effect: () => { const own = R.shuffle(g.provincesOf(g.state.player).slice()).slice(0, 3); own.forEach(p => g.addArmy(-1, p.id, Math.round(500 + p.pop * 50), null)); P(g).stability = 20; g.state.flags.collapse = 0; return 'Steel will decide who rules.'; } },
      ];
    } });

  def({ id: 'pactOffer', title: 'An Offer of Friendship', scene: 'diplomacy', weight: 0, trigger: true,
    text: (g, c) => `Envoys of ${g.state.factions[c.fid].name} arrive with gifts, proposing a ${g.rel(c.fid) > 65 ? 'formal alliance' : 'pact of non-aggression'} between your realms.`,
    choices: (g, c) => [
      { text: 'Accept.', tip: g.rel(c.fid) > 65 ? 'Alliance' : 'Non-aggression pact', effect: () => { g.setTreaty(g.state.player, c.fid, g.rel(c.fid) > 65 ? 'alliance' : 'pact'); g.addRel(c.fid, 10); g.log(`A treaty is sealed with ${g.state.factions[c.fid].name}.`, 'diplo'); } },
      { text: 'Decline.', tip: '−10 relations', effect: () => g.addRel(c.fid, -10) },
    ] });

  E.list = L;
  E.roll = function (g) {
    const st = g.state;
    // merchant debt
    if (st.flags.debt > 0) { st.flags.debt--; const f = g.player(); f.res.gold = Math.max(0, f.res.gold - 80); }
    const n = R.chance(0.8) ? (R.chance(0.25) ? 2 : 1) : 0;
    st.eventsSeen = st.eventsSeen || {};
    const used = new Set();
    for (let i = 0; i < n; i++) {
      const pool = L.filter(e => !e.trigger && !used.has(e.id) && (!e.once || st.eventsSeen[e.id] == null) && (!e.cond || e.cond(g)) && (typeof e.weight === 'function' ? e.weight(g) : e.weight) > 0 && (st.eventsSeen[e.id] == null ? -99 : st.eventsSeen[e.id]) < st.turn - 4);
      if (!pool.length) break;
      const e = R.weighted(pool, x => typeof x.weight === 'function' ? x.weight(g) : x.weight);
      const ctx = e.setup ? e.setup(g) : {};
      if (ctx === null) continue;
      used.add(e.id); st.eventsSeen[e.id] = st.turn;
      g.queue.push({ type: 'event', ev: e.id, ctx });
    }
  };
  G.Events = E;
})(window);
