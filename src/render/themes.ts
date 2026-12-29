import type { CosmeticThemeId } from '../sim/types';

export interface CosmeticThemePalette {
  readonly id: CosmeticThemeId;
  readonly name: string;
  // Terrain tile colors
  readonly emptyTop: string;
  readonly emptyApex: string;
  readonly emptySide: string;
  readonly pentagonTop: string;
  readonly pentagonApex: string;
  readonly pentagonSide: string;
  readonly meadowTop: string;
  readonly meadowApex: string;
  readonly meadowSide: string;
  readonly meadowPolarTop: string;
  readonly meadowPolarApex: string;
  readonly meadowPolarSide: string;
  readonly forestTop: string;
  readonly forestApex: string;
  readonly forestSide: string;
  readonly forestAncientTop: string;
  readonly forestAncientApex: string;
  readonly forestAncientSide: string;
  readonly beachSand: string;
  // Foliage & props
  readonly broadleafColors: readonly [string, string];
  readonly ancientLeafColors: readonly [string, string];
  readonly pineColors: readonly [string, string];
  readonly polarPineColors: readonly [string, string];
  readonly flowerPalette: readonly string[];
  readonly roofPalette: readonly string[];
  // Water shader uniforms
  readonly waterShallow: string;
  readonly waterDeep: string;
  readonly waterNight: string;
  readonly waterFoam: string;
  readonly waterBiolume: number;
  // Atmosphere uniforms
  readonly atmoDay: string;
  readonly atmoSunset: string;
  readonly atmoNight: string;
}

export const COSMETIC_THEMES: Readonly<Record<CosmeticThemeId, CosmeticThemePalette>> = {
  classic: {
    id: 'classic',
    name: 'Storybook Classic',
    emptyTop: '#3b465c',
    emptyApex: '#455169',
    emptySide: '#283042',
    pentagonTop: '#4c5f82',
    pentagonApex: '#5c739c',
    pentagonSide: '#303c54',
    meadowTop: '#6ec26b',
    meadowApex: '#7dcf78',
    meadowSide: '#478449',
    meadowPolarTop: '#86b592',
    meadowPolarApex: '#9bc4a5',
    meadowPolarSide: '#557860',
    forestTop: '#3e8e57',
    forestApex: '#4aa065',
    forestSide: '#28603b',
    forestAncientTop: '#2e7549',
    forestAncientApex: '#388555',
    forestAncientSide: '#1e4f32',
    beachSand: '#ecd096',
    broadleafColors: ['#45a35a', '#5bb865'],
    ancientLeafColors: ['#246b42', '#348752'],
    pineColors: ['#2e7d4b', '#3c9159'],
    polarPineColors: ['#b8d8d0', '#457a67'],
    flowerPalette: ['#ff8fab', '#ffe066', '#b892ff', '#72efdd', '#ffb76b'],
    roofPalette: ['#d9644a', '#c95744', '#e0814c', '#5b7aa6'],
    waterShallow: '#34c9bc',
    waterDeep: '#145e8e',
    waterNight: '#0c213d',
    waterFoam: '#f4fcff',
    waterBiolume: 0.0,
    atmoDay: '#66b8ff',
    atmoSunset: '#ff8e5e',
    atmoNight: '#2c428a',
  },
  sakura: {
    id: 'sakura',
    name: 'Sakura Spring',
    emptyTop: '#464a63',
    emptyApex: '#535875',
    emptySide: '#2f3247',
    pentagonTop: '#695c8a',
    pentagonApex: '#8070a8',
    pentagonSide: '#443a5c',
    meadowTop: '#86cc8f',
    meadowApex: '#9edba4',
    meadowSide: '#558f5f',
    meadowPolarTop: '#a6ccba',
    meadowPolarApex: '#beded0',
    meadowPolarSide: '#6c8f80',
    forestTop: '#6ea884',
    forestApex: '#80bd97',
    forestSide: '#477058',
    forestAncientTop: '#9c6e8e',
    forestAncientApex: '#b884a7',
    forestAncientSide: '#66455d',
    beachSand: '#f5dec2',
    broadleafColors: ['#f7a8c4', '#ffd0e0'],
    ancientLeafColors: ['#f085b2', '#ffb8d4'],
    pineColors: ['#488a78', '#5fa692'],
    polarPineColors: ['#e8d8ea', '#739e95'],
    flowerPalette: ['#ffb3cf', '#fff0f5', '#ffd6e7', '#ffe899', '#d6b8ff'],
    roofPalette: ['#b84c69', '#8f5d8c', '#d97280', '#4e6c96'],
    waterShallow: '#58d4d4',
    waterDeep: '#246c9e',
    waterNight: '#162040',
    waterFoam: '#fff7fa',
    waterBiolume: 0.08,
    atmoDay: '#8ac8ff',
    atmoSunset: '#ff96b8',
    atmoNight: '#3e3b80',
  },
  autumn: {
    id: 'autumn',
    name: 'Autumn Amber',
    emptyTop: '#4a454d',
    emptyApex: '#59525c',
    emptySide: '#322e36',
    pentagonTop: '#6e5c52',
    pentagonApex: '#877064',
    pentagonSide: '#4a3d36',
    meadowTop: '#b5b858',
    meadowApex: '#c9cc6a',
    meadowSide: '#787a38',
    meadowPolarTop: '#a8ad7e',
    meadowPolarApex: '#bdc291',
    meadowPolarSide: '#6e7350',
    forestTop: '#8c693a',
    forestApex: '#a37b45',
    forestSide: '#5c4424',
    forestAncientTop: '#78462c',
    forestAncientApex: '#8f5435',
    forestAncientSide: '#4d2c1b',
    beachSand: '#e3be84',
    broadleafColors: ['#e86f3a', '#f0a33b'],
    ancientLeafColors: ['#c94436', '#e67e2e'],
    pineColors: ['#4c6e46', '#67874f'],
    polarPineColors: ['#d9cfb8', '#6b7d5e'],
    flowerPalette: ['#ff9f43', '#ff6b6b', '#feca57', '#e58e26', '#f8c291'],
    roofPalette: ['#a84432', '#c76d34', '#7d4d38', '#4f6278'],
    waterShallow: '#38a8a8',
    waterDeep: '#194d70',
    waterNight: '#121e33',
    waterFoam: '#faf5eb',
    waterBiolume: 0.0,
    atmoDay: '#7fb5e0',
    atmoSunset: '#ff7b3b',
    atmoNight: '#303463',
  },
  biolume: {
    id: 'biolume',
    name: 'Starlight Biolume',
    emptyTop: '#24304a',
    emptyApex: '#2e3e5e',
    emptySide: '#171f33',
    pentagonTop: '#3e427a',
    pentagonApex: '#5459a3',
    pentagonSide: '#25284d',
    meadowTop: '#2b8a84',
    meadowApex: '#3aa8a1',
    meadowSide: '#1a5754',
    meadowPolarTop: '#45809c',
    meadowPolarApex: '#589ab8',
    meadowPolarSide: '#2a5166',
    forestTop: '#1d6970',
    forestApex: '#27828a',
    forestSide: '#114247',
    forestAncientTop: '#3b3c8a',
    forestAncientApex: '#4f50b5',
    forestAncientSide: '#232459',
    beachSand: '#7ec4c9',
    broadleafColors: ['#2ce8d5', '#5eb8ff'],
    ancientLeafColors: ['#9d6bff', '#4ef2e8'],
    pineColors: ['#22999e', '#38c4ba'],
    polarPineColors: ['#a6f0ff', '#4b80a8'],
    flowerPalette: ['#4ef7ff', '#c278ff', '#6effc2', '#ff78d4', '#85b8ff'],
    roofPalette: ['#6c5ce7', '#00cec9', '#a29bfe', '#e84393'],
    waterShallow: '#1ce0d8',
    waterDeep: '#0d316b',
    waterNight: '#06122b',
    waterFoam: '#b0fbff',
    waterBiolume: 1.0,
    atmoDay: '#42d9ff',
    atmoSunset: '#b85eff',
    atmoNight: '#1d3278',
  },
};

export function getCosmeticTheme(id: CosmeticThemeId): CosmeticThemePalette {
  return COSMETIC_THEMES[id] ?? COSMETIC_THEMES.classic;
}
