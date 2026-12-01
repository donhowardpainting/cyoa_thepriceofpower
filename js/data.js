// Static game data: terrains, buildings, traits, names, faction templates.
(function (G) {
  const D = {};

  D.SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];

  D.TERRAIN = {
    plains:    { name: 'Plains',    food: 3, gold: 1.0, wood: 0.5, stone: 0.2, defense: 1.0,  pop: 1.2, color: '#c9b46a' },
    forest:    { name: 'Forest',    food: 1.6, gold: 0.7, wood: 3, stone: 0.3, defense: 1.2,  pop: 0.9, color: '#6f8a4a' },
    hills:     { name: 'Hills',     food: 1.8, gold: 0.9, wood: 1, stone: 2, defense: 1.3,  pop: 0.9, color: '#a9955c' },
    mountains: { name: 'Mountains', food: 0.8, gold: 1.2, wood: 0.6, stone: 3.5, defense: 1.6, pop: 0.6, color: '#8d8270' },
    marsh:     { name: 'Marshes',   food: 1.4, gold: 0.6, wood: 1.2, stone: 0.1, defense: 1.25, pop: 0.7, color: '#7b8b60' },
    coast:     { name: 'Coastland', food: 2.4, gold: 1.5, wood: 0.6, stone: 0.4, defense: 1.0,  pop: 1.1, color: '#c8b882' },
  };

  // Buildings: max level 3. cost scales with level.
  D.BUILDINGS = {
    farm:     { name: 'Farmsteads',    desc: '+50% food per level',                 cost: { gold: 40, wood: 30 },  icon: 'wheat' },
    lumber:   { name: 'Lumber Camp',   desc: '+60% timber per level',               cost: { gold: 30, wood: 10 },  icon: 'log' },
    quarry:   { name: 'Quarry',        desc: '+60% stone per level',                cost: { gold: 50, wood: 30 },  icon: 'stone' },
    market:   { name: 'Market Town',   desc: '+40% gold per level, +1 development', cost: { gold: 80, wood: 40, stone: 20 }, icon: 'coin' },
    barracks: { name: 'Barracks',      desc: '+manpower, better recruits',          cost: { gold: 60, wood: 40, stone: 20 }, icon: 'sword' },
    walls:    { name: 'Stone Walls',   desc: '+30% defence, +garrison per level',   cost: { gold: 60, stone: 80 }, icon: 'tower' },
    church:   { name: 'Chapel',        desc: '-unrest, +prestige, +piety',          cost: { gold: 70, wood: 20, stone: 40 }, icon: 'church' },
  };

  D.CATHEDRAL_STAGES = [
    { name: 'Foundations',     cost: { gold: 300, stone: 300, wood: 100 } },
    { name: 'Crypt & Nave',    cost: { gold: 450, stone: 450, wood: 200 } },
    { name: 'Flying Buttresses', cost: { gold: 600, stone: 600, wood: 250 } },
    { name: 'Rose Windows',    cost: { gold: 800, stone: 350, wood: 150 } },
    { name: 'The Great Spire', cost: { gold: 1000, stone: 800, wood: 300 } },
  ];

  D.TRAITS = {
    brave:      { name: 'Brave',      mar: 2, desc: 'Fearless in battle.', opposite: 'craven' },
    craven:     { name: 'Craven',     mar: -2, desc: 'Avoids danger at any cost.', opposite: 'brave' },
    just:       { name: 'Just',       stw: 1, dip: 1, unrest: -5, desc: 'Fair judge of the common folk.', opposite: 'cruel' },
    cruel:      { name: 'Cruel',      int: 2, dip: -2, unrest: 5, desc: 'Rules through fear.', opposite: 'just' },
    pious:      { name: 'Pious',      dip: 1, piety: 1, desc: 'Devout and beloved by clergy.', opposite: 'cynical' },
    cynical:    { name: 'Cynical',    int: 1, desc: 'Trusts nothing holy.', opposite: 'pious' },
    ambitious:  { name: 'Ambitious',  all: 1, loyalty: -15, desc: 'Hungers for more.', opposite: 'content' },
    content:    { name: 'Content',    loyalty: 15, desc: 'Satisfied with their lot.', opposite: 'ambitious' },
    greedy:     { name: 'Greedy',     stw: 2, dip: -1, desc: 'Counts every coin twice.', opposite: 'generous' },
    generous:   { name: 'Generous',   dip: 2, stw: -1, desc: 'Open-handed with friends.', opposite: 'greedy' },
    scholar:    { name: 'Scholar',    stw: 2, int: 1, desc: 'Learned in letters.', opposite: null },
    genius:     { name: 'Genius',     all: 3, desc: 'A once-in-a-century mind.', opposite: 'slow' },
    slow:       { name: 'Slow',       all: -2, desc: 'Dull of wit.', opposite: 'genius' },
    strong:     { name: 'Strong',     mar: 2, health: 1, desc: 'Built like an oak.', opposite: null },
    charismatic:{ name: 'Charismatic',dip: 3, desc: 'Commands any room.', opposite: null },
    paranoid:   { name: 'Paranoid',   int: 2, dip: -1, desc: 'Sees daggers in every shadow.', opposite: null },
    drunkard:   { name: 'Drunkard',   stw: -2, health: -1, desc: 'Fond of the cup.', opposite: null },
    wounded:    { name: 'Wounded',    mar: -1, health: -1, desc: 'Bears grievous scars.', opposite: null },
    ill:        { name: 'Ill',        all: -1, health: -2, desc: 'Wracked by sickness.', opposite: null },
    warrior:    { name: 'Veteran',    mar: 3, desc: 'Hardened by many campaigns.', opposite: null },
    builder:    { name: 'Builder',    stw: 2, desc: 'Loves stone and mortar.', opposite: null },
    schemer:    { name: 'Schemer',    int: 3, loyalty: -10, desc: 'Weaves webs of intrigue.', opposite: null },
    beloved:    { name: 'Beloved',    dip: 2, unrest: -5, desc: 'Adored by the people.', opposite: null },
    tyrant:     { name: 'Tyrant',     unrest: 10, mar: 1, desc: 'Infamous for oppression.', opposite: 'beloved' },
  };
  D.BIRTH_TRAITS = ['brave', 'craven', 'just', 'cruel', 'pious', 'cynical', 'ambitious', 'content', 'greedy', 'generous', 'scholar', 'strong', 'charismatic', 'paranoid'];

  D.MALE_NAMES = ['Aldric', 'Edmund', 'Godfrey', 'Roland', 'Baldwin', 'Leofric', 'Osric', 'Theobald', 'Aldous', 'Bertram', 'Conrad', 'Duncan', 'Everard', 'Gerald', 'Hugh', 'Ivo', 'Lothar', 'Merek', 'Odo', 'Percival', 'Ranulf', 'Stephen', 'Tristan', 'Ulric', 'Walter', 'Wystan', 'Alaric', 'Bors', 'Cedric', 'Drogo', 'Emeric', 'Fulk', 'Gawain', 'Harold', 'Jory', 'Lambert', 'Matthias', 'Norbert', 'Oswin', 'Piers', 'Reynard', 'Sigmund', 'Tancred', 'Wilfred', 'Ansel', 'Benedict', 'Corwin', 'Eadric'];
  D.FEMALE_NAMES = ['Adela', 'Beatrix', 'Cecily', 'Edith', 'Eleanor', 'Gisela', 'Hilda', 'Isolde', 'Joan', 'Matilda', 'Rosamund', 'Sybil', 'Agnes', 'Blanche', 'Constance', 'Elfrida', 'Emma', 'Godiva', 'Helena', 'Ida', 'Juliana', 'Margery', 'Odelia', 'Petronilla', 'Richenza', 'Theodora', 'Ursula', 'Alys', 'Brunhild', 'Clarice', 'Elswyth', 'Gwendolyn', 'Ermengarde', 'Mabel', 'Yolanda', 'Avelina', 'Ingrid', 'Lettice', 'Melisende', 'Oriel'];
  D.DYNASTY_NAMES = ['Ashford', 'Blackmere', 'Valcourt', 'Dunmorrow', 'Greyhelm', 'Ravensworth', 'Thornwood', 'Halloway', 'Stormholt', 'Kestrel', 'Montfaucon', 'Wyvernhall', 'Larkspur', 'Ironvale', 'Coldbrook', 'Aurelian', 'Hartwell', 'Brightwater'];
  D.EPITHETS = {
    great: 'the Great', just: 'the Just', cruel: 'the Cruel', pious: 'the Pious', brave: 'the Bold', craven: 'the Timid', builder: 'the Builder',
    warrior: 'the Conqueror', scholar: 'the Wise', genius: 'the Learned', beloved: 'the Beloved', tyrant: 'the Terrible', generous: 'the Generous',
    greedy: 'the Grasping', drunkard: 'the Sot', young: 'the Young', old: 'the Old', short: 'the Brief', unready: 'the Unready',
  };

  D.PROVINCE_PREFIX = ['Ash', 'Bran', 'Cold', 'Dun', 'Elder', 'Fen', 'Gold', 'Hollow', 'Iron', 'Kings', 'Long', 'Mill', 'North', 'Oak', 'Raven', 'Salt', 'Thorn', 'Under', 'West', 'Wolf', 'Black', 'White', 'Stag', 'Briar', 'Ember', 'Frost', 'Mist', 'High', 'Low', 'Red', 'Silver', 'Stone', 'Swan', 'Wyrm', 'Hart', 'Elm'];
  D.PROVINCE_SUFFIX = ['ford', 'mere', 'wick', 'dale', 'march', 'moor', 'gate', 'holt', 'stead', 'vale', 'haven', 'reach', 'fell', 'by', 'ton', 'barrow', 'combe', 'field', 'helm', 'wood', 'brook', 'cliff', 'watch', 'shire'];

  D.FACTION_TEMPLATES = [
    { name: 'Kingdom of Valdoria',  color: '#9b2d2d', banner: 'cross',  personality: 'aggressive' },
    { name: 'Duchy of Hesk',        color: '#2d5d9b', banner: 'chevron', personality: 'cautious' },
    { name: 'Margravate of Orlen',  color: '#3c7a3a', banner: 'bend',   personality: 'opportunist' },
    { name: 'Principality of Cair', color: '#7a4a9b', banner: 'pale',   personality: 'diplomatic' },
    { name: 'Jarldom of Skarth',    color: '#3a3a3a', banner: 'saltire', personality: 'aggressive' },
  ];
  D.PLAYER_COLORS = ['#b8862b', '#a33b6b', '#2b8a8a', '#c25b1f', '#5a6fb8'];
  D.NEUTRAL_COLOR = '#8a8070';
  D.REBEL_COLOR = '#5a1a12';

  D.COUNCIL_ROLES = {
    chancellor: { name: 'Chancellor', stat: 'dip', desc: 'Improves relations and diplomatic success.' },
    marshal:    { name: 'Marshal',    stat: 'mar', desc: 'Leads armies and trains troops.' },
    steward:    { name: 'Steward',    stat: 'stw', desc: 'Increases income and harvests.' },
    spymaster:  { name: 'Spymaster',  stat: 'int', desc: 'Uncovers plots, runs covert schemes.' },
    chaplain:   { name: 'Court Chaplain', stat: 'dip', desc: 'Calms unrest and blesses the realm.' },
  };

  D.EDUCATION = {
    dip: { name: 'Diplomacy', desc: 'Tutored in rhetoric and courtly manners' },
    mar: { name: 'Martial',   desc: 'Trained at arms by the Marshal' },
    stw: { name: 'Stewardship', desc: 'Taught ledgers and estates' },
    int: { name: 'Intrigue',  desc: 'Schooled in secrets by the Spymaster' },
  };

  D.TAX_LEVELS = [
    { name: 'Lenient', gold: 0.7, unrest: -4 },
    { name: 'Fair',    gold: 1.0, unrest: 0 },
    { name: 'Heavy',   gold: 1.35, unrest: 5 },
    { name: 'Crushing',gold: 1.7, unrest: 11 },
  ];

  D.DIFFICULTY = {
    squire: { name: 'Squire',   startMul: 1.5, aiMul: 0.75, eventBad: 0.8 },
    lord:   { name: 'Lord',     startMul: 1.0, aiMul: 1.0,  eventBad: 1.0 },
    king:   { name: 'Sovereign',startMul: 0.8, aiMul: 1.25, eventBad: 1.2 },
  };

  G.D = D;
})(window);
