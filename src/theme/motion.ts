import { Easing } from 'react-native-reanimated';

// Shared motion constants. Entrances use the SPRING config (exported from components/ui).
export const EXIT_MS = 180;
export const EXIT_EASING = Easing.out(Easing.cubic);
export const EXIT_TIMING = { duration: EXIT_MS, easing: EXIT_EASING };

// Tab switch: the content fade and the nav lens share this duration.
export const TAB_MS = 220;
export const TAB_TIMING = { duration: TAB_MS, easing: EXIT_EASING };

// Page entrance: a short ease-out timing, so it never overshoots or lingers.
export const ENTER_MS = 200;
export const ENTER_TIMING = { duration: ENTER_MS, easing: EXIT_EASING };

// Full-page slide: a calm ease-out, no overshoot.
export const PAGE_MS = 260;
export const PAGE_TIMING = { duration: PAGE_MS, easing: EXIT_EASING };
