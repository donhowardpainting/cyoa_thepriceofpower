// Entry point: title & setup screens, game lifecycle, turn flow, persistence.
(function (G) {
  const D = G.D, A = G.Art, UI = G.UI;
  const $ = s => document.querySelector(s);
  const game = new G.Game();
  let map = null;
  G.game = game;

  function show(id) { document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id)); }

  // ---------- title ----------
  function titleScreen() {
    show('title-screen');
    $('#title-art').innerHTML = A.scene('castle', 3);
    const meta = G.Game.saveMeta();
    $('#btn-continue').hidden = !meta;
    $('#continue-meta').textContent = meta ? `${meta.ruler} · ${meta.name} · A.D. ${meta.year}` : '';
  }
  $('#btn-new').onclick = () => setupScreen();
  $('#btn-continue').onclick = () => loadGame();
  $('#btn-howto').onclick = () => { UI.g = game; UI.showHowTo(); };

  // ---------- setup ----------
  const setup = { color: D.PLAYER_COLORS[0], pattern: 'chevron', charge: 'star', look: (Math.random() * 1e9) | 0 };
  function setupScreen() {
    show('setup-screen');
    $('#in-trait').innerHTML = D.BIRTH_TRAITS.map(t => `<option value="${t}">${D.TRAITS[t].name}</option>`).join('');
    $('#in-trait').value = 'just';
    $('#pick-color').innerHTML = D.PLAYER_COLORS.concat(['#8e2a22', '#2a6a3a', '#1e3a6a', '#4a2a5a']).map(c => `<div class="swatch ${c === setup.color ? 'sel' : ''}" data-c="${c}" style="background:${c}"></div>`).join('');
    renderHeraldry();
    updatePreview();
  }
  function renderHeraldry() {
    $('#pick-pattern').innerHTML = ['chevron', 'cross', 'bend', 'pale', 'saltire', 'fess', 'quarterly'].map(p => `<button class="chip ${p === setup.pattern ? 'sel' : ''}" data-p="${p}">${A.shield(setup.color, p, 26, null)}</button>`).join('');
    $('#pick-charge').innerHTML = ['star', 'tower', 'crescent', 'roundel', ''].map(c => `<button class="chip ${c === (setup.charge || '') ? 'sel' : ''}" data-ch="${c}">${A.shield(setup.color, null, 26, c || null)}</button>`).join('');
  }
  function updatePreview() {
    $('#preview-shield').innerHTML = A.shield(setup.color, setup.pattern, 80, setup.charge || null);
    const sex = $('#in-sex').value;
    $('#preview-portrait').innerHTML = A.portrait({ look: setup.look, sex }, { color: setup.color, role: 'ruler', age: 26 });
    $('#preview-name').textContent = `${sex === 'M' ? 'King' : 'Queen'} ${$('#in-ruler').value || '—'} of House ${$('#in-dynasty').value || '—'}`;
  }
  $('#setup-screen').addEventListener('click', e => {
    const sw = e.target.closest('.swatch'); if (sw) { setup.color = sw.dataset.c; document.querySelectorAll('.swatch').forEach(s => s.classList.toggle('sel', s === sw)); renderHeraldry(); updatePreview(); }
    const p = e.target.closest('[data-p]'); if (p) { setup.pattern = p.dataset.p; renderHeraldry(); updatePreview(); }
    const c = e.target.closest('[data-ch]'); if (c) { setup.charge = c.dataset.ch; renderHeraldry(); updatePreview(); }
  });
  ['#in-sex', '#in-ruler', '#in-dynasty'].forEach(s => $(s).addEventListener('input', updatePreview));
  $('#in-sex').addEventListener('change', () => { const n = $('#in-ruler'); const male = $('#in-sex').value === 'M'; if (male && D.FEMALE_NAMES.includes(n.value)) n.value = G.R.pick(D.MALE_NAMES); if (!male && D.MALE_NAMES.includes(n.value)) n.value = G.R.pick(D.FEMALE_NAMES); updatePreview(); });
  $('#btn-reroll').onclick = () => { setup.look = (Math.random() * 1e9) | 0; updatePreview(); };
  $('#btn-setup-back').onclick = titleScreen;
  $('#btn-start').onclick = () => {
    const opts = {
      kingdom: $('#in-kingdom').value.trim() || 'Kingdom of Aldmere', dynasty: $('#in-dynasty').value.trim() || 'Ashford', ruler: $('#in-ruler').value.trim() || 'Aldric',
      rulerSex: $('#in-sex').value, focus: $('#in-focus').value, trait: $('#in-trait').value, difficulty: $('#in-diff').value,
      color: setup.color, banner: { pattern: setup.pattern, charge: setup.charge || null }, look: setup.look,
    };
    const btn = $('#btn-start'); btn.disabled = true; btn.textContent = 'Painting the realm…';
    setTimeout(() => { try { startNew(opts); } finally { btn.disabled = false; btn.textContent = 'Take the Crown'; } }, 30);
  };

  // ---------- lifecycle ----------
  function mountMap() {
    if (map) { map.dead = true; const old = $('#map'); const fresh = old.cloneNode(false); old.replaceWith(fresh); }
    show('game-screen');
    map = new G.MapView($('#map'), game.world, game, {
      onClick: (pid, army) => UI.onMapClick(pid, army),
      onHover: (pid, x, y, army) => UI.onHover(pid, x, y, army),
      onRightClick: () => UI.selectProvince(null),
    });
    G.map = map;
    UI.init(game, map);
    UI.selected = null; UI.army = null;
    map.dirtyOwners = true;
    setTimeout(() => map.focusOn(game.player().capital, map.minScale() * 1.6), 300);
  }
  let wired = false;
  function wireGame() {
    if (wired) return; wired = true;
    game.on('owners', () => { if (map) map.dirtyOwners = true; });
    game.on('aiMove', (a, from) => { if (map) map.animateArmy(a, from, a.prov); });
    game.on('aiBattle', rep => { if (map) map.battleEffect(rep.pid, false); });
    UI.emitNew = () => setupScreen();
    UI.emitTitle = () => titleScreen();
    UI.emitMenu = () => openMenu();
  }
  function startNew(opts) {
    wireGame();
    game.newGame(opts);
    const r = game.ruler(); if (opts.look) r.look = opts.look;
    mountMap();
    UI.refresh();
    game.save();
    setTimeout(async () => {
      await UI.notice(`The Reign of ${game.fullName(r)}`, `The crown of the ${opts.kingdom} rests upon your brow. Rival realms circle like wolves, free lords hold the borderlands, and the barons watch to see what manner of sovereign you will be. Grow your realm, guard your bloodline, and let the chroniclers decide your legend.`, 'succession', r.id, 0);
    }, 600);
  }
  function loadGame() {
    wireGame();
    if (!game.load()) { UI.toast && UI.toast('No saved chronicle found.', true); return; }
    mountMap();
    UI.refresh();
    UI.toast(`Welcome back, ${game.fullName(game.ruler())}.`);
  }

  // ---------- turn ----------
  let ending = false;
  async function endTurn() {
    if (ending || UI.busy || !game.state || game.state.gameOver) return;
    ending = true;
    UI.selectProvince(null); UI.hideTip();
    const prevYear = game.state.year;
    game.endTurn();
    const cur = document.createElement('div'); cur.className = 'turn-curtain';
    cur.innerHTML = `<div class="yr">A.D. ${prevYear + 1}<small>${G.R.pick(['The seasons turn', 'Another year passes', 'Snow melts, the fields green', 'The chroniclers dip their quills'])}</small></div>`;
    document.body.appendChild(cur); setTimeout(() => cur.remove(), 1450);
    map.dirtyOwners = true;
    UI.refresh();
    await UI.wait(1100);
    const res = await UI.processQueue();
    if (res !== 'stop' && game.state && !game.state.gameOver) game.save();
    UI.refresh();
    ending = false;
  }
  $('#btn-end').onclick = endTurn;
  document.addEventListener('keydown', e => {
    if (!$('#game-screen').classList.contains('active') || $('#modal-root').classList.contains('show')) return;
    if (e.target.matches('input,select,textarea')) return;
    if (e.key === 'Enter' && e.shiftKey) endTurn();
    if (e.key === 'Escape') UI.selectProvince(null);
  });
  $('#btn-save').onclick = () => UI.toast(game.save() ? 'The chronicle is saved.' : 'Could not save.', false);
  $('#btn-menu').onclick = () => openMenu();
  async function openMenu() {
    const r = await UI.modal(`<div class="modal-body"><h2>The Royal Chancery</h2><div class="choices">
      <button class="choice" data-close="resume">Return to the throne</button>
      <button class="choice" data-close="save">Save the chronicle</button>
      <button class="choice" data-close="load">Load the last saved chronicle</button>
      <button class="choice" data-close="howto">The Art of Rule</button>
      <button class="choice" data-close="new">Begin a new reign</button>
      <button class="choice" data-close="title">Return to the title</button></div></div>`);
    if (r === 'save') UI.toast(game.save() ? 'The chronicle is saved.' : 'Could not save.');
    if (r === 'load') loadGame();
    if (r === 'howto') UI.showHowTo();
    if (r === 'new') { if (await UI.confirm('Abandon this Reign?', 'Your current chronicle will be lost unless saved.', 'death', 'Begin anew', 'Stay')) setupScreen(); }
    if (r === 'title') titleScreen();
  }

  titleScreen();
})(window);
