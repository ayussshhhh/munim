import { useStore } from '../state/store';
import { PALETTES, type Palette } from './tokens';

// Current palette, following the theme the user picked in Settings.
export function useColors(): Palette {
  return PALETTES[useStore().settings.theme];
}
