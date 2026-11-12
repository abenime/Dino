import { describe, expect, it } from 'vitest';
import {
  SHARED_DINOSAUR_IDS,
  SHARED_THEME_CONTRACT,
  SHARED_THEME_IDS,
} from '../generated/shared-contracts';
import { DEFAULT_SETTINGS, DINOS, THEMES, getDino, getTheme, themeStyle } from './themes';

describe('generated shared presentation contract', () => {
  it('exposes exactly the five canonical themes and eight dinosaurs', () => {
    expect(THEMES.map((theme) => theme.id)).toEqual([...SHARED_THEME_IDS]);
    expect(DINOS.map((dinosaur) => dinosaur.id)).toEqual([...SHARED_DINOSAUR_IDS]);
    expect(DEFAULT_SETTINGS.themeId).toBe(SHARED_THEME_CONTRACT.defaultThemeId);
    expect(DEFAULT_SETTINGS.dinoId).toBe('tyrannosaurus');
  });

  it('maps every canonical palette token and local copied asset URL', () => {
    for (const theme of THEMES) {
      const style = themeStyle(theme);
      expect(style).toContain(`--void: ${theme.palette.background}`);
      expect(style).toContain(`--raised: ${theme.palette.surfaceRaised}`);
      expect(style).toContain(`--focus: ${theme.palette.focus}`);
      expect(theme.assetUrl).toBe(`/generated/${theme.asset}`);
      expect(theme.normalBrowsingAnimated).toBe(false);
    }
    for (const dinosaur of DINOS) expect(dinosaur.assetUrl).toBe(`/generated/${dinosaur.asset}`);
  });

  it('falls back only to canonical defaults', () => {
    expect(getTheme('haunted-graveyard').id).toBe('haunted-graveyard');
    expect(getDino('tyrannosaurus').id).toBe('tyrannosaurus');
  });
});
