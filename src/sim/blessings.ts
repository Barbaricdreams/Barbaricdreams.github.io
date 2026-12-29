import type { BlessingId, PlanetBlessing } from './types';

export const BLESSINGS: readonly PlanetBlessing[] = [
  {
    id: 'archipelago_spirit',
    name: 'Archipelago Spirit',
    description: 'Villages evolve into Harbors with just 1 Ocean neighbor and earn +20 bonus points.',
    icon: '⚓',
    accentColor: '#38bdf8',
    tag: 'Coastal',
  },
  {
    id: 'ley_resonance',
    name: 'Ley Resonance',
    description: 'Pentagon Ley Nodes grant 3× points instead of 2× and award +2 bonus deck tiles.',
    icon: '💎',
    accentColor: '#c084fc',
    tag: 'Arcane',
  },
  {
    id: 'trade_winds',
    name: 'Trade Winds',
    description: 'Windmills boost Meadows & Villages up to 2 tiles away for +8 synergy points.',
    icon: '🌬️',
    accentColor: '#fbbf24',
    tag: 'Harvest',
  },
  {
    id: 'raincallers_grace',
    name: "Raincaller's Grace",
    description: 'Every Mountain irrigates all adjacent Meadows and Deserts regardless of Ocean.',
    icon: '🌧️',
    accentColor: '#60a5fa',
    tag: 'Climate',
  },
  {
    id: 'forest_heart',
    name: 'Forest Heart',
    description: 'Ancient Canopies evolve with just 2 connected Forests and summon double bird flocks.',
    icon: '🌲',
    accentColor: '#34d399',
    tag: 'Wilds',
  },
  {
    id: 'geothermal_bloom',
    name: 'Geothermal Bloom',
    description: 'Volcanoes transform adjacent Deserts into lush Meadows on placement and grant +25 points.',
    icon: '🌋',
    accentColor: '#fb7185',
    tag: 'Volcanic',
  },
  {
    id: 'starlight_compass',
    name: 'Starlight Compass',
    description: 'Observatories gain +10 bonus points for every adjacent evolved tile.',
    icon: '🔭',
    accentColor: '#818cf8',
    tag: 'Astral',
  },
  {
    id: 'abundant_harvest',
    name: 'Abundant Harvest',
    description: 'Completing any World Wish awards +3 additional deck tiles.',
    icon: '🌾',
    accentColor: '#facc15',
    tag: 'Voyage',
  },
  {
    id: 'sacred_waters',
    name: 'Sacred Waters',
    description: 'Sanctuaries count as Ocean for adjacent Harbors, Reefs, and Oases (+12 bonus).',
    icon: '🪷',
    accentColor: '#2dd4bf',
    tag: 'Mystic',
  },
  {
    id: 'alpine_heritage',
    name: 'Alpine Heritage',
    description: 'Snow-Capped Peaks form with just 2 connected Mountains and grant +15 bonus points.',
    icon: '🏔️',
    accentColor: '#e2e8f0',
    tag: 'Highland',
  },
  {
    id: 'flow_mastery',
    name: 'Flow Mastery',
    description: 'Flow Combo climbs twice as fast and never drops below ×1.5 once ignited.',
    icon: '⚡',
    accentColor: '#f472b6',
    tag: 'Combo',
  },
  {
    id: 'monsoon_blessing',
    name: 'Monsoon Blessing',
    description: 'Raincaller charges in 4 placements (down from 6) and washes a 2-ring storm radius.',
    icon: '⛈️',
    accentColor: '#38bdf8',
    tag: 'Power',
  },
] as const;

export const BLESSING_MAP: Readonly<Record<BlessingId, PlanetBlessing>> = Object.fromEntries(
  BLESSINGS.map((b) => [b.id, b]),
) as Record<BlessingId, PlanetBlessing>;

export function getBlessing(id: BlessingId): PlanetBlessing {
  return BLESSING_MAP[id];
}

export function hasBlessing(
  active: readonly BlessingId[] | ReadonlySet<BlessingId> | undefined,
  id: BlessingId,
): boolean {
  if (!active) return false;
  if (active instanceof Set) return active.has(id);
  return (active as readonly BlessingId[]).includes(id);
}

/**
 * Deterministically rolls `count` (default 3) distinct unowned Planet Blessings for an Era Draft.
 */
export function rollBlessingChoices(
  owned: readonly BlessingId[],
  rng: () => number,
  count = 3,
): PlanetBlessing[] {
  const ownedSet = new Set<BlessingId>(owned);
  const pool = BLESSINGS.filter((b) => !ownedSet.has(b.id));
  if (pool.length <= count) return [...pool];

  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }
  return shuffled.slice(0, count);
}
