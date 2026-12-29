import { Easing } from 'react-native-reanimated';

// Shared motion constants. Entrances use the SPRING config (exported from components/ui).
export const EXIT_MS = 180;
export const EXIT_EASING = Easing.out(Easing.cubic);
export const EXIT_TIMING = { duration: EXIT_MS, easing: EXIT_EASING };

// Tab switch: the content fade and the nav lens share this duration.
export const TAB_MS = 220;
export const TAB_TIMING = { duration: TAB_MS, easing: EXIT_EASING };
