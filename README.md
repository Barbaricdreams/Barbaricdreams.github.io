# ORBITA 4.0 — Living Pocket Planet

A tactile, 100% procedural 3D **Tiny Planet Builder & Deep Strategic Ecosystem Game** built with **Three.js + TypeScript + Vite**, crafted for one-handed OLED mobile play (iPhone 14 Pro Max & PWA) and desktop browsers alike—with zero external textures, models, or audio files.

**Play Live:** [https://barbaricdreams.github.io/](https://barbaricdreams.github.io/)

---

## What's New in ORBITA 4.0 — Deep Strategy & Gameplay Expansion

- **Epoch Goal Bar & 1-of-2 Tile Pack Drafting:** Start every Voyage with a lean starter deck and race to fill your **Epoch Score Goal Bar**. Every Epoch milestone slides up a **1-of-2 Themed Tile Pack Draft** (*Coastal Fleet*, *Alpine Timber*, *Golden Harvest*, *Astral Mystic*, *Volcanic Forge*, *Oasis Nomads*) so you can specialize your build and keep your run alive.
- **Three Living Resources, Spatial Tensions & Perfect Ring Fits:**
  - Balance **Vitality** (emerald), **Prosperity** (amber), and **Aether** (violet)—spending Aether directly on tactical powers.
  - Navigate readable **Spatial Tensions** previewed live as pulsing coral 3D warning arcs: *Volcanic Scorch* (`-10`) turns into *Steam Fertility* (`+18`) when cooled by Ocean or Glacial Springs; overcrowded Villages (`-8`) crave Meadow, Windmill, or Harbor balance; Arid Deserts dry Forests unless bloomed into Emerald Oases, while giving Observatories `+10 Clear Skies`.
  - Surround any placed tile cleanly with zero negative tensions to trigger a **PERFECT RING! (+45 pts, +1 Tile, +2 Aether)**.
- **Macro-Planet Networks Rendered Live in 3D:**
  - **Sea Trade Routes:** Link 2+ Harbors across contiguous Ocean tiles to ignite shimmering golden 3D sea-lane arcs with extra sailboats and deck rewards.
  - **Ley Line Constellations:** Connect 2+ occupied Pentagon Ley Nodes via Sanctuaries, Observatories, or Evolved tiles to fire luminous violet starlight beams across the globe (`+10%` score multiplier per active Ley Line).
  - **Great Biome Landmarks:** Discover 5+ contiguous Great Forests, Great Mountain Ranges, or Great Oceans for one-time Landmark bonuses.
- **3 Tactical Aether Powers:** Spend Aether anytime from your thumb dock—**Flux Reroll (`2⚡`)** to refresh your 3-card hand, **Raincaller (`3⚡`)** to irrigate tiles and cool scorching Volcanoes, or **Awaken Surge (`5⚡`)** to unleash a Golden Harvest that double-scores a tile's synergies.
- **Dynamic Celestial World Events:** Every ~9 turns, a 4-turn event sweeps the globe—**Meteor Shower** (harvest glowing 3D **Starfall Shards** for `+70 pts, +3 Tiles, +3 Aether`), **Solar Eclipse** (twilight lighting + `2×` Observatories/Sanctuaries/Villages), **Monsoon Trade Winds** (`+15` & instant moisture on Oceans/Windmills/Harbors), and **Lantern Festival** (double Wish tile rewards + festive sky lanterns).
- **5 Handcrafted Planet Trials & Captain's Log:** Take on **Maritime Republic**, **Ring of Fire**, **Starlight Constellation**, **Oasis of Life**, and **Grand Harmony** to earn Gold Medals tracked alongside your Archetype bests, Longest Trade Route, Highest Flow, and Evolution Codex in the **Captain's Log**.

---

## Visual & Audio Craft

- **Cinema-Grade Selective Bloom & PMREM Reflections:** Mobile-tuned `EffectComposer` + `UnrealBloomPass` + `OutputPass` pipeline with an **`Ultra` / `Eco`** Graphics Quality toggle in Settings.
- **Painterly Procedural Terrain & Handcrafted Miniature Dioramas:** Seamless 3D spherical noise micro-detail, hex-bevel crevice AO, curved palm trees, waterfall plunge-pool mist, glowing volcanic lava veins, Sky Temples with counter-rotating astrolabe rings, timber-framed cottages, lighthouses, and Era-V **Celestial Planetary Rings** with real-time planet-shadow eclipses.
- **Living Micro-World & Macro Diorama Camera:** Wing-flapping birds, sailboats with silky wakes, village lantern carts, sky lanterns, and a smooth **32° Macro Diorama** horizon tilt when pinching close.
- **Photo Mode Studio:** Sun Angle scrubber, Weather cycle, Planetary Ring toggle, and framed Postcard PNG export.
- **Era-Reactive Generative Web Audio:** Synthesized D-major pentatonic kalimba/marimba plucks, biome foley, adaptive ocean/night ambience, and distinct v4 audio cues for Perfect Rings, Trade Routes, Ley Lines, Starfall Harvests, Pack Drafts, Aether Powers, Tensions, and Trial Victories.

---

## Controls

| Action | Touch (iPhone / Mobile) | Mouse / Desktop |
| :--- | :--- | :--- |
| **Spin Planet** | 1-finger drag | Left-click + drag |
| **Zoom & Macro Diorama Tilt** | 2-finger pinch (pinch close to tilt toward the horizon!) | Mouse wheel / Trackpad scroll |
| **Preview & Place Tile** | Tap empty tile to see 3D Synergy & Tension Arcs, tap again (or Place) to confirm | Click empty tile to preview, click again (or Place) to confirm |
| **Inspect Placed Tile** | Tap any placed tile to view stats & evolution hints | Click any placed tile to inspect |
| **Aether Powers** | Tap `Flux 2⚡` (instant), or tap `Rain 3⚡` / `Awaken 5⚡` then tap target tile | Click power button, then click target tile on the globe |
| **Quick Place & Graphics** | Toggle Quick Place or `Ultra` / `Eco` graphics in Settings | Toggle Quick Place or `Ultra` / `Eco` graphics in Settings |

---

## Development

```bash
npm install
npm run dev      # Start local Vite dev server
npm test         # Run Vitest geodesic, synergy & v4 strategy unit tests
npm run build    # Type-check and build production bundle to dist/
npm run preview  # Preview production build locally
```
