# ORBITA — Living Pocket Planet

A tactile, 100% procedural 3D **Tiny Planet Builder & Ecosystem Toy** built with **Three.js + TypeScript + Vite**, crafted for one-handed mobile play on OLED displays and desktop browsers alike.

**Play Live:** [https://barbaricdreams.github.io/](https://barbaricdreams.github.io/)

---

## Highlights

- **162-Tile Geodesic World:** A mathematically exact Frequency-4 Goldberg polyhedron (150 hexagons + 12 crystalline pentagon **Ley Nodes** with 2× Resonance bonuses) with Polar, Temperate, and Equatorial latitude climate zones.
- **Living Biomes & Dynamic Evolutions:** Place **Ocean**, **Meadow**, **Forest**, **Mountain**, **Desert**, **Village**, **Windmill**, and **Observatory** tiles to trigger adjacency synergies and visual evolutions—including **Harbors**, **Ancient Canopies**, **Emerald Oases**, **Golden Wheat**, **Prosperous Hamlets**, **Snow-Capped Peaks**, **Deep Reefs**, and **Stargazer Spires**.
- **Voyage Mode & Zen Sandbox:** Play **Voyage Mode** with a 3-card hand, Hold slot, Undo, **World Wishes** mini-quests, and **Era Wonders** (Migratory Birds, Hot Air Balloons, Lighthouse Beacons, Polar Aurora Borealis)—or switch anytime to **Zen Sandbox** with unlimited tiles, Eraser, Time-of-Day scrubber, Weather controls, and Photo Mode.
- **Autonomous Spherical Ecosystem:** Trade-wind clouds and rain curtains, boid bird flocks, pathfinding harbor sailboats with wake rings, hot air balloons, chimney smoke, night fireflies, and glowing amber cottage windows—all rendered procedurally with zero external 3D models or textures.
- **Generative Web Audio Soundscape:** Synthesized pentatonic kalimba/marimba plucks, biome foley, celebratory Wish arpeggios, and an adaptive ambient soundscape using pure Web Audio API (zero audio files).
- **Solar System Gallery & PWA:** Completed planets are saved locally so you can revisit and spin past worlds anytime. Supports **Add to Home Screen** on iOS for full-screen OLED play.

---

## Controls

| Action | Touch (iPhone / Mobile) | Mouse / Desktop |
| :--- | :--- | :--- |
| **Spin Planet** | 1-finger drag | Left-click + drag |
| **Zoom In / Out** | 2-finger pinch | Mouse wheel / Trackpad scroll |
| **Preview & Place Tile** | Tap a tile to preview synergies, tap again (or Confirm) to place | Click to preview, click again (or Confirm) to place |
| **Quick Place** | Enable in Settings for instant single-tap placement | Enable in Settings for instant single-click placement |

---

## Development

```bash
npm install
npm run dev      # Start local Vite dev server
npm test         # Run Vitest geodesic & simulation unit tests
npm run build    # Type-check and build production bundle to dist/
npm run preview  # Preview production build locally
```
