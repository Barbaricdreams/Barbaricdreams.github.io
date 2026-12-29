# ORBITA 3.0 — Living Pocket Planet

A tactile, 100% procedural 3D **Tiny Planet Builder & Strategic Ecosystem Toy** built with **Three.js + TypeScript + Vite**, crafted for one-handed OLED mobile play (iPhone 14 Pro Max & PWA) and desktop browsers alike—with zero external textures or 3D models.

**Play Live:** [https://barbaricdreams.github.io/](https://barbaricdreams.github.io/)

---

## What's New in ORBITA 3.0 — Visual Masterpiece

- **Cinema-Grade Selective Bloom & PMREM Reflections:** Mobile-tuned `EffectComposer` + `UnrealBloomPass` + `OutputPass` pipeline makes glowing cottage windows, street lanterns, volcano lava veins, Sky Temple crystals, aurora ribbons, and 3D Synergy Arcs genuinely radiate without washing out daytime colors—paired with a procedural studio-sky `PMREM` environment map and an **`Ultra` / `Eco`** Graphics Quality toggle in Settings.
- **Painterly Procedural Terrain & Cartographer's Empty Globe:** Seamless 3D spherical noise micro-detail (grass mottling, wind-rippled sand, rock strata, crystalline snow sparkle), hex-bevel crevice AO, golden-hour terminator wrap, recessed starlight cartography on empty tiles with pulsing Pentagon Ley Node constellations, and underwater caustics.
- **Handcrafted Multi-Part Miniature Dioramas:** Curved 5-frond palm trees, multi-peak alpine crags with frothy waterfall plunge-pool mist, glowing volcanic lava veins, colonnaded Sky Temples with dual counter-rotating golden astrolabe rings, timber-framed cottages with glowing street lanterns and arched stone bridges, desert sandstone obelisks, and striped lighthouses—all instanced for smooth mobile framerates.
- **Celestial Grandeur — Milky Way Nebula & Era-V Planetary Rings:** A deep-space OLED-black Milky Way nebula backdrop, dual-shell inner + outer atmospheric horizon haze, sunset-lit multi-lobe billowy clouds, and shimmering **Celestial Planetary Rings** with real-time analytical planet-shadow eclipses (auto-unlocking at Era V and toggleable anytime in Sandbox & Photo Mode).
- **Living Micro-World & Macro Diorama Camera:** Wing-flapping birds, curved-sail boats with silky wakes, glowing lantern carts gliding along village footpaths, polar snow flurries, and sunlit wildflower pollen motes. Pinching close (`dist < 5.8`) smoothly tilts the camera into a **32° Macro Diorama** horizon view framed against the glowing atmosphere and stars.
- **Jewel-Like UI & Photo Mode Studio:** Tactile fanned Voyage hand cards with biome accent glow, liquid-glass Harmony/Flow meters, and a sleek floating **Photo Mode Studio** with Sun Angle scrubber, Weather cycle, Planetary Ring toggle, and framed Postcard PNG export.

## Core Gameplay Features

- **5 Planet Archetypes & Primeval Starter Worlds:** Begin every voyage on a handcrafted 14–18 tile primeval continent—choose from **Archipelago**, **Alpine Fjords**, **Sunlit Oasis**, **Volcanic Caldera**, or the deterministic **Daily Planet** puzzle.
- **10 Living Biomes & 14 Dynamic Evolutions:** Alongside **Ocean, Meadow, Forest, Mountain, Desert, Village, Windmill,** and **Observatory**, harness geothermal **Volcanoes** (*Caldera Lagoon*, *Magma Spire*) and mystical **Sanctuaries** (*Coral Sanctuary*, *Sky Temple*)—all tracked in an interactive **Evolution Codex**.
- **Era I–V Progression & 1-of-3 Planet Blessings Draft:** Reaching new Harmony milestones advances your planet's Era and lets you draft **1 of 3 build-defining Relics** from a pool of 12 Planet Blessings.
- **Flow Combo Multiplier (`×1` → `×5`) & Active Raincaller Power:** Chain synergistic placements to build your Flow multiplier and musical shimmer, and charge the **Raincaller** storm button every 6 placements.
- **Era-Reactive Generative Web Audio:** Synthesized pentatonic kalimba/marimba plucks, Era-blooming chord progressions, Flow-scaled harmonic shimmer, biome foley, and adaptive ocean/night ambience with zero external audio files.

---

## Controls

| Action | Touch (iPhone / Mobile) | Mouse / Desktop |
| :--- | :--- | :--- |
| **Spin Planet** | 1-finger drag | Left-click + drag |
| **Zoom & Macro Diorama Tilt** | 2-finger pinch (pinch close to tilt toward the horizon!) | Mouse wheel / Trackpad scroll |
| **Preview & Place Tile** | Tap empty tile to see 3D Synergy Arcs, tap again (or Place) to confirm | Click empty tile to preview, click again (or Place) to confirm |
| **Inspect Placed Tile** | Tap any placed tile to view stats & evolution hints | Click any placed tile to inspect |
| **Raincaller Power** | Tap charged Raincaller button, then tap any tile on the globe | Click charged Raincaller button, then click target tile |
| **Quick Place & Graphics** | Toggle Quick Place or `Ultra` / `Eco` graphics in Settings | Toggle Quick Place or `Ultra` / `Eco` graphics in Settings |

---

## Development

```bash
npm install
npm run dev      # Start local Vite dev server
npm test         # Run Vitest geodesic, synergy & v2 systems unit tests
npm run build    # Type-check and build production bundle to dist/
npm run preview  # Preview production build locally
```
