import { getLargestConnectedEndpointCount } from './networks';
import type {
  BiomeType,
  LeyLine,
  ResourcePool,
  TileCell,
  TileState,
  TradeRoute,
  TrialDefinition,
  TrialId,
  TrialObjectiveStatus,
  TrialProgress,
} from './types';

export const PLANET_TRIALS: readonly TrialDefinition[] = [
  {
    id: 'maritime_republic',
    numeral: 'I',
    name: 'The Maritime Republic',
    subtitle: 'Archipelago Trade Network',
    description: 'Chart the sunlit archipelago and link 3 thriving Harbors into a single Sea Trade Network.',
    goalSummary: 'Connect 3 Harbors via Sea Trade Route',
    icon: '⛵',
    accentColor: '#38bdf8',
    archetype: 'archipelago',
    seed: 4101,
    deckLimit: 28,
    starterDeckBiomes: [
      'ocean', 'ocean', 'ocean', 'ocean', 'ocean', 'ocean',
      'village', 'village', 'village', 'village', 'village',
      'meadow', 'meadow', 'meadow', 'meadow',
      'windmill', 'windmill', 'windmill',
      'forest', 'forest', 'forest',
      'sanctuary', 'sanctuary',
      'mountain', 'mountain',
      'observatory', 'ocean', 'village',
    ],
  },
  {
    id: 'ring_of_fire',
    numeral: 'II',
    name: 'Ring of Fire',
    subtitle: 'Geothermal Mastery',
    description: 'Tame 3 Volcanoes with Ocean or Glacial Springs (zero scorching!) and reach Era III.',
    goalSummary: '3 Cooled Volcanoes (0 scorching) & Era III',
    icon: '🌋',
    accentColor: '#fb7185',
    archetype: 'volcanic_caldera',
    seed: 4202,
    deckLimit: 30,
    starterDeckBiomes: [
      'volcano', 'volcano', 'volcano', 'volcano',
      'ocean', 'ocean', 'ocean', 'ocean', 'ocean', 'ocean',
      'mountain', 'mountain', 'mountain', 'mountain',
      'meadow', 'meadow', 'meadow', 'meadow',
      'forest', 'forest', 'forest',
      'village', 'village', 'village',
      'sanctuary', 'sanctuary',
      'windmill', 'windmill',
      'observatory', 'ocean',
    ],
  },
  {
    id: 'starlight_constellation',
    numeral: 'III',
    name: 'Starlight Constellation',
    subtitle: 'Pentagon Ley Network',
    description: 'Weave Sanctuaries, Observatories, and Evolved tiles to ignite a Ley Line linking 3 Pentagon Nodes.',
    goalSummary: 'Link 3 Pentagon Ley Nodes in one Ley Line',
    icon: '✨',
    accentColor: '#c084fc',
    archetype: 'alpine_fjords',
    seed: 4303,
    deckLimit: 32,
    starterDeckBiomes: [
      'observatory', 'observatory', 'observatory', 'observatory', 'observatory',
      'sanctuary', 'sanctuary', 'sanctuary', 'sanctuary', 'sanctuary',
      'mountain', 'mountain', 'mountain', 'mountain',
      'ocean', 'ocean', 'ocean', 'ocean',
      'forest', 'forest', 'forest', 'forest',
      'meadow', 'meadow', 'meadow',
      'village', 'village', 'village',
      'windmill', 'windmill', 'observatory', 'sanctuary',
    ],
  },
  {
    id: 'oasis_of_life',
    numeral: 'IV',
    name: 'Oasis of Life',
    subtitle: 'Blooming Equatorial Dunes',
    description: 'Irrigate the arid dunes into 4 Emerald Oases and cultivate 50+ Vitality.',
    goalSummary: '4 Emerald Oases & 50+ Vitality',
    icon: '🌴',
    accentColor: '#34d399',
    archetype: 'sunlit_oasis',
    seed: 4404,
    deckLimit: 30,
    starterDeckBiomes: [
      'desert', 'desert', 'desert', 'desert', 'desert',
      'ocean', 'ocean', 'ocean', 'ocean', 'ocean', 'ocean',
      'mountain', 'mountain', 'mountain',
      'meadow', 'meadow', 'meadow', 'meadow',
      'forest', 'forest', 'forest', 'forest',
      'sanctuary', 'sanctuary', 'sanctuary',
      'village', 'village',
      'windmill', 'windmill', 'observatory',
    ],
  },
  {
    id: 'grand_harmony',
    numeral: 'V',
    name: 'Grand Harmony',
    subtitle: 'Tri-Resource Equilibrium',
    description: 'Reach Era IV while balancing Vitality ≥ 45, Prosperity ≥ 45, and Aether ≥ 25 simultaneously.',
    goalSummary: 'Era IV + 45 Vitality, 45 Prosperity, 25 Aether',
    icon: '👑',
    accentColor: '#fbbf24',
    archetype: 'archipelago',
    seed: 4505,
    deckLimit: 40,
    starterDeckBiomes: [
      'ocean', 'ocean', 'ocean', 'ocean', 'ocean', 'ocean',
      'meadow', 'meadow', 'meadow', 'meadow', 'meadow',
      'forest', 'forest', 'forest', 'forest', 'forest',
      'village', 'village', 'village', 'village', 'village',
      'windmill', 'windmill', 'windmill', 'windmill',
      'mountain', 'mountain', 'mountain', 'mountain',
      'observatory', 'observatory', 'observatory', 'observatory',
      'sanctuary', 'sanctuary', 'sanctuary', 'sanctuary',
      'volcano', 'volcano', 'desert',
    ],
  },
] as const;

export function getTrialDefinition(id: TrialId): TrialDefinition {
  return PLANET_TRIALS.find((t) => t.id === id) ?? PLANET_TRIALS[0];
}

export interface TrialEvalContext {
  readonly cells: readonly TileCell[];
  readonly tiles: readonly TileState[];
  readonly tradeRoutes: readonly TradeRoute[];
  readonly leyLines: readonly LeyLine[];
  readonly resources: ResourcePool;
  readonly era: number;
  readonly deckRemaining: number;
}

/**
 * Counts how many Volcanoes on the planet are cooled (adjacent to Ocean or Glacial Spring)
 * and how many are currently scorching an adjacent Village or Forest without cooling.
 */
export function countVolcanoCoolingStats(
  cells: readonly TileCell[],
  tiles: readonly TileState[],
): { cooledVolcanoes: number; scorchingVolcanoes: number } {
  let cooledVolcanoes = 0;
  let scorchingVolcanoes = 0;

  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i].biome !== 'volcano') continue;
    const neighbors = cells[i].neighbors;
    const isCooled = neighbors.some((nbId) => {
      const nb = tiles[nbId];
      return nb.biome === 'ocean' || nb.evolution === 'glacial_spring';
    });

    if (isCooled) {
      cooledVolcanoes++;
    } else {
      const isScorching = neighbors.some((nbId) => {
        const nb = tiles[nbId];
        return nb.biome === 'village' || nb.biome === 'forest';
      });
      if (isScorching) scorchingVolcanoes++;
    }
  }

  return { cooledVolcanoes, scorchingVolcanoes };
}

export function evaluateTrialProgress(
  trial: TrialDefinition,
  ctx: TrialEvalContext,
): TrialProgress {
  const objectives: TrialObjectiveStatus[] = [];

  switch (trial.id) {
    case 'maritime_republic': {
      const connectedHarbors = getLargestConnectedEndpointCount(ctx.tradeRoutes);
      objectives.push({
        label: 'Connected Harbors',
        current: connectedHarbors,
        target: 3,
        met: connectedHarbors >= 3,
      });
      break;
    }

    case 'ring_of_fire': {
      const { cooledVolcanoes, scorchingVolcanoes } = countVolcanoCoolingStats(
        ctx.cells,
        ctx.tiles,
      );
      objectives.push({
        label: 'Cooled Volcanoes',
        current: cooledVolcanoes,
        target: 3,
        met: cooledVolcanoes >= 3,
      });
      objectives.push({
        label: 'Zero Scorching',
        current: scorchingVolcanoes === 0 ? 1 : 0,
        target: 1,
        met: scorchingVolcanoes === 0,
      });
      objectives.push({
        label: 'Reach Era III',
        current: ctx.era,
        target: 3,
        met: ctx.era >= 3,
      });
      break;
    }

    case 'starlight_constellation': {
      const connectedPentagons = getLargestConnectedEndpointCount(ctx.leyLines);
      objectives.push({
        label: 'Linked Ley Pentagons',
        current: connectedPentagons,
        target: 3,
        met: connectedPentagons >= 3,
      });
      break;
    }

    case 'oasis_of_life': {
      let oases = 0;
      for (const t of ctx.tiles) {
        if (t.evolution === 'emerald_oasis') oases++;
      }
      objectives.push({
        label: 'Emerald Oases',
        current: oases,
        target: 4,
        met: oases >= 4,
      });
      objectives.push({
        label: 'Vitality',
        current: ctx.resources.vitality,
        target: 50,
        met: ctx.resources.vitality >= 50,
      });
      break;
    }

    case 'grand_harmony': {
      objectives.push({
        label: 'Reach Era IV',
        current: ctx.era,
        target: 4,
        met: ctx.era >= 4,
      });
      objectives.push({
        label: 'Vitality',
        current: ctx.resources.vitality,
        target: 45,
        met: ctx.resources.vitality >= 45,
      });
      objectives.push({
        label: 'Prosperity',
        current: ctx.resources.prosperity,
        target: 45,
        met: ctx.resources.prosperity >= 45,
      });
      objectives.push({
        label: 'Aether',
        current: ctx.resources.aether,
        target: 25,
        met: ctx.resources.aether >= 25,
      });
      break;
    }
  }

  const completed = objectives.length > 0 && objectives.every((o) => o.met);
  const failed = !completed && ctx.deckRemaining === 0;
  const summary = completed
    ? `Trial Complete — ${trial.name}`
    : failed
      ? `Out of tiles — ${trial.name}`
      : objectives.map((o) => `${o.label}: ${o.current}/${o.target}`).join(' · ');

  return {
    trialId: trial.id,
    objectives,
    completed,
    failed,
    summary,
  };
}

export function buildTrialDeck(trial: TrialDefinition, rng: () => number): BiomeType[] {
  const deck = [...trial.starterDeckBiomes];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}
