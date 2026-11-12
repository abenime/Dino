import {
  SHARED_DINOSAUR_IDS,
  SHARED_THEME_CONTRACT,
  SHARED_THEME_IDS,
} from '../generated/shared-contracts';
import type { BrowserSettings, DinoId, ThemeId } from './types';

export type ThemeDefinition = (typeof SHARED_THEME_CONTRACT.themes)[number];
export type DinoDefinition = (typeof SHARED_THEME_CONTRACT.dinosaurs)[number];

export const THEMES: readonly ThemeDefinition[] = SHARED_THEME_CONTRACT.themes;
export const DINOS: readonly DinoDefinition[] = SHARED_THEME_CONTRACT.dinosaurs;
export const THEME_IDS: readonly ThemeId[] = SHARED_THEME_IDS;
export const DINO_IDS: readonly DinoId[] = SHARED_DINOSAUR_IDS;

export const DEFAULT_SETTINGS: BrowserSettings = {
  themeId: SHARED_THEME_CONTRACT.defaultThemeId,
  dinoId: 'tyrannosaurus',
  searchEngine: 'duckduckgo',
  homepage: 'dino://newtab',
  reducedMotion: false,
  muted: false,
  blockingEnabled: true,
  sleepAfterMinutes: 15,
  restoreSession: true,
  showFavorites: true,
};

export function getTheme(id: ThemeId): ThemeDefinition {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0];
}

export function getDino(id: DinoId): DinoDefinition {
  return DINOS.find((dinosaur) => dinosaur.id === id) ?? DINOS[0];
}

export function themeStyle(theme: ThemeDefinition): string {
  const palette = theme.palette;
  return [
    ['background', palette.background],
    ['void', palette.background],
    ['surface', palette.surface],
    ['surface-raised', palette.surfaceRaised],
    ['raised', palette.surfaceRaised],
    ['primary', palette.primary],
    ['secondary', palette.secondary],
    ['accent', palette.accent],
    ['accent2', palette.secondary],
    ['text', palette.text],
    ['ink', palette.text],
    ['text-muted', palette.textMuted],
    ['muted', palette.textMuted],
    ['danger', palette.danger],
    ['focus', palette.focus],
  ].map(([key, value]) => `--${key}: ${value}`).join('; ');
}
