import React from 'react';
import { StyleSheet, Text as RNText, type TextProps } from 'react-native';
import { font } from '../theme/tokens';

// Every piece of text goes through here, so the font family is set in one place.
// Heavier weights map to the Black face; everything else uses Roman.
export function Text({ style, ...rest }: TextProps) {
  const flat = StyleSheet.flatten(style) ?? {};
  const weight = flat.fontWeight;
  const heavy = weight === 'bold' || weight === '600' || weight === '700' || weight === '800' || weight === '900';
  const family = flat.fontFamily ?? (heavy ? font.bold : font.regular);
  return <RNText {...rest} style={[flat, { fontFamily: family, fontWeight: undefined }]} />;
}
