# The Price of Power

A medieval kingdom strategy adventure that runs in the browser. Every decision shapes your realm: manage resources, expand your territory, negotiate alliances, command armies, put down rebellions, and keep a royal dynasty alive across generations.

## Play

Open `index.html` in a modern browser. There is no build step and nothing to install. Fonts load from Google Fonts when you're online; without a connection the game falls back to serif fonts.

## Features

- **Procedural painted world.** Each game generates a new continent with organic provinces, rivers, mountains, forests, and marshes. The map is painted pixel by pixel in a watercolor style, and realm borders are drawn as pigment that pools at the edges.
- **Animated map.** Clouds drift across it, the sea shimmers, ships sail the coasts, and banners wave over towns and armies. Armies march along arcs, battles throw up smoke and sparks, and rebel provinces burn.
- **Economy.** Five resources (gold, food, timber, stone, manpower), seven building types, taxation, famine, population growth, and unrest.
- **War.** Armies march and attack. Battles weigh numbers, experience, commanders, terrain, and walls, and each one plays as an animated scene with a written report. Commanders can be wounded, slain, or become veterans, and the sovereign can lead in person.
- **Diplomacy and intrigue.** Four rival AI kingdoms, each with its own personality. You can send gifts, sign pacts, form alliances, demand tribute, and declare or end wars. Your spymaster can sow discord, steal gold, or attempt assassinations.
- **Dynasty.** Rulers age, fall ill, marry, have children, and die. Inheritance follows primogeniture, but you can name a different heir. You choose each child's education, can arrange local or foreign royal marriages, and may face pretenders and regencies. Dead rulers receive epithets, and the house keeps a record of past rulers and a family tree.
- **Royal council.** Five councillors, each with skills, traits, and loyalty. When one dies or betrays you, you appoint a replacement.
- **Events.** Over 35 narrative events with illustrated scenes, choices, and skill checks, plus triggered crises such as pretenders, baronial revolts, and offers of peace or alliance.
- **Five victory paths.** Conquest, High King by Accord, Ancient Bloodline, Golden Age, and Eternal Legacy (the Great Cathedral).
- Autosave every year, and a responsive layout that works on desktop and mobile.

## Code layout

| File | Purpose |
|---|---|
| `js/rng.js` | Seeded RNG and value noise |
| `js/data.js` | Terrains, buildings, traits, names |
| `js/art.js` | Procedural SVG portraits, heraldry, event scenes, icons |
| `js/mapgen.js` | World generation |
| `js/maprender.js` | Canvas map painting, animation, camera |
| `js/game.js` | Simulation: economy, characters, diplomacy, battles, turns |
| `js/ai.js` | Rival kingdoms, rebels |
| `js/events.js` | Narrative events |
| `js/ui.js` | Panels, modals, battle animation |
| `js/main.js` | Screens, lifecycle, saving |

All artwork is generated in code (SVG and canvas with painterly displacement filters). There are no external image assets.
