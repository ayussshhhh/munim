import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { ensureFreshRate } from '../data/fxRates';
import { todayIso } from '../domain/dates';
import { convertMinor } from '../domain/fx';
import { formatMoney } from '../domain/money';
import type { CurrencyCode } from '../domain/types';
import { space } from '../theme/tokens';
import { Caption, Chip, Field } from './ui';

export type FxPick = { rate: number; rateOn: string; source: 'reference' | 'manual' };

// Looks up the reference rate for from -> to (account-currency units per one `from` unit). When none is available,
// or the user asks to type one, `fx` comes from the typed rate. `initial` seeds a saved rate and skips the lookup.
export function useFxRate(from: string, to: string, initial?: FxPick) {
  const active = from !== to;
  const [auto, setAuto] = useState<FxPick | null>(initial ?? null);
  const [loading, setLoading] = useState(false);
  const [manualOn, setManualOn] = useState(initial?.source === 'manual');
  const [raw, setRaw] = useState(initial?.source === 'manual' ? String(initial.rate) : '');
  const seeded = !!initial;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setManualOn(false);
    setRaw('');
    setAuto(null);
  }, [from, to]);

  useEffect(() => {
    if (!active || seeded) return;
    let live = true;
    setLoading(true);
    setAuto(null);
    ensureFreshRate(from, to)
      .then((r) => {
        if (live) setAuto(r ? { rate: r.rate, rateOn: r.rateOn, source: 'reference' } : null);
      })
      .catch(() => {
        if (live) setAuto(null);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [from, to, active, seeded]);

  const manual = active && (manualOn || (!loading && auto === null));
  const typed = Number(raw.replace(',', '.'));
  const fx: FxPick | null = !active
    ? null
    : manual
      ? typed > 0 && Number.isFinite(typed)
        ? { rate: typed, rateOn: todayIso(), source: 'manual' }
        : null
      : auto;
  return { active, loading, manual, setManualOn, raw, setRaw, fx, auto };
}

export type FxState = ReturnType<typeof useFxRate>;

// The rate, its date, the converted amount, and a field to type the rate yourself.
export function FxRateBlock({ state, from, to, amountMinor }: { state: FxState; from: string; to: string; amountMinor: number | null }) {
  if (!state.active) return null;
  const { fx } = state;
  return (
    <View style={{ gap: space.s1 }}>
      {state.loading ? (
        <Caption>Fetching the exchange rate…</Caption>
      ) : fx ? (
        <Caption>{`1 ${from} = ${fx.rate} ${to}, ${fx.source === 'manual' ? 'typed by you' : 'dated'} ${fx.rateOn}`}</Caption>
      ) : (
        <Caption tone="neg">No rate available. Type the rate.</Caption>
      )}
      {fx && amountMinor !== null && amountMinor > 0 ? (
        <Caption>{`About ${formatMoney(convertMinor(amountMinor, from, to, fx.rate), to as CurrencyCode)} in ${to}`}</Caption>
      ) : null}
      {state.manual ? (
        <Field
          label={`Type the rate (1 ${from} in ${to})`}
          accessibilityLabel="Type the rate"
          keyboardType="decimal-pad"
          value={state.raw}
          onChangeText={state.setRaw}
        />
      ) : null}
      {!state.loading && state.auto ? (
        <View style={{ flexDirection: 'row' }}>
          <Chip
            label={state.manual ? 'Use the reference rate' : 'Type the rate'}
            selected={false}
            onPress={() => state.setManualOn(!state.manual)}
          />
        </View>
      ) : null}
    </View>
  );
}
