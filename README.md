# ORBITA 2.0 — Living Pocket Planet

A tactile, 100% procedural 3D **Tiny Planet Builder & Strategic Ecosystem Toy** built with **Three.js + TypeScript + Vite**, crafted for one-handed OLED mobile play (iPhone 14 Pro Max & PWA) and desktop browsers alike.

**Play Live:** [https://barbaricdreams.github.io/](https://barbaricdreams.github.io/)

---

## What's New in ORBITA 2.0

- **5 Planet Archetypes & Primeval Starter Worlds:** Begin every voyage on a handcrafted 14–18 tile primeval continent with coastlines, peaks, and dormant Pentagon Ley Shrines—choose from **Archipelago**, **Alpine Fjords**, **Sunlit Oasis**, **Volcanic Caldera**, or the deterministic **Daily Planet** puzzle.
- **10 Living Biomes & 14 Dynamic Evolutions:** Alongside **Ocean, Meadow, Forest, Mountain, Desert, Village, Windmill,** and **Observatory**, harness geothermal **Volcanoes** (*Caldera Lagoon*, *Magma Spire*) and mystical **Sanctuaries** (*Coral Sanctuary*, *Sky Temple*)—all tracked in an interactive **Evolution Codex**.
- **Era I–V Progression & 1-of-3 Planet Blessings Draft:** Reaching new Harmony milestones advances your planet's Era and lets you draft **1 of 3 build-defining Relics** from a pool of 12 Planet Blessings (e.g., *Archipelago Spirit*, *Ley Resonance*, *Trade Winds*, *Geothermal Bloom*, *Forest Heart*, *Abundant Harvest*).
- **Flow Combo Multiplier (`×1` → `×5`) & Active Raincaller Power:** Chain synergistic placements to build your Flow multiplier and musical shimmer, and charge the **Raincaller** storm button every 6 placements to summon a localized rainstorm over any tile and its neighbors.
- **3D Tactile Juice & Real-Time Storybook Shadows:** Real-time `PCFSoftShadowMap` planetary shadows, 1.7× chunkier low-poly diorama silhouettes, sandy shoreline rims, animated waterfalls, glowing lava craters, **3D curved Synergy Arcs** during preview, placement particle bursts, surface shockwaves, shooting stars, and 3D-projected floating `+45` / `HARBOR!` popups.
- **Tap-to-Inspect Tile Card & Postcard PNG Export:** Tap any placed tile to inspect its biome, evolution, population, temperature/moisture climate bars, and next evolution hint. Export high-res **Planet Postcard PNGs** from Photo Mode or Planet Completion, and earn **Mastery Stars** to unlock 4 swappable **Cosmetic Themes** (*Storybook Classic*, *Sakura Spring*, *Autumn Amber*, *Bioluminescent Night*).
- **Era-Reactive Generative Web Audio:** Synthesized pentatonic kalimba/marimba plucks, Era-blooming chord progressions, Flow-scaled harmonic shimmer, biome foley (volcano rumbles, crystal chimes, thunder/rain wash), and adaptive ocean/night ambience with zero external audio files.

---

## Controls

| Action | Touch (iPhone / Mobile) | Mouse / Desktop |
| :--- | :--- | :--- |
| **Spin Planet** | 1-finger drag | Left-click + drag |
| **Zoom In / Out** | 2-finger pinch | Mouse wheel / Trackpad scroll |
| **Preview & Place Tile** | Tap empty tile to see 3D Synergy Arcs, tap again (or Place) to confirm | Click empty tile to preview, click again (or Place) to confirm |
| **Inspect Placed Tile** | Tap any placed tile to view stats & evolution hints | Click any placed tile to inspect |
| **Raincaller Power** | Tap charged Raincaller button, then tap any tile on the globe | Click charged Raincaller button, then click target tile |
| **Quick Place** | Enable in Settings for instant single-tap placement | Enable in Settings for instant single-click placement |

---

## Development

```bash
npm install
npm run dev      # Start local Vite dev server
npm test         # Run Vitest geodesic, synergy & v2 systems unit tests
npm run build    # Type-check and build production bundle to dist/
npm run preview  # Preview production build locally
```
