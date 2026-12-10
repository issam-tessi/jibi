import * as Haptics from 'expo-haptics';
import { memo, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const ITEM = 44;
const VISIBLE = 5;
const PAD = ((VISIBLE - 1) / 2) * ITEM;

/** Numbers from `from` to `to` in `step`s, without float noise. */
export function range(from: number, to: number, step: number) {
  const out: number[] = [];
  for (let i = 0; from + i * step <= to + 1e-9; i++) out.push(Math.round((from + i * step) * 100) / 100);
  return out;
}

const nearest = (values: number[], v: number | null) => {
  if (v == null) return 0;
  let best = 0;
  for (let i = 1; i < values.length; i++) if (Math.abs(values[i] - v) < Math.abs(values[best] - v)) best = i;
  return best;
};

function tick() {
  if (Platform.OS === 'web') {
    try {
      (navigator as Navigator & { vibrate?: (ms: number) => boolean }).vibrate?.(4);
    } catch {}
  } else Haptics.selectionAsync().catch(() => {});
}

/**
 * A scroll wheel (like the iOS time picker): roll it to pick a number, it clicks into place on each value.
 * Tap a value to jump to it; tap the one in the middle to type an exact number.
 */
export function Wheel({
  values,
  value,
  onChange,
  format = (v: number) => String(v),
  label,
}: {
  values: number[];
  value: number | null;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  label?: string;
}) {
  const theme = useTheme();
  const ref = useRef<ScrollView>(null);
  const index = nearest(values, value);
  const current = useRef(index);
  const [center, setCenter] = useState(index);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const snapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const valuesRef = useRef(values);
  valuesRef.current = values;

  // Follow changes made from outside (a quick button, a different set) without echoing them back.
  useEffect(() => {
    if (index !== current.current) {
      current.current = index;
      setCenter(index);
      ref.current?.scrollTo({ y: index * ITEM, animated: false });
    }
  }, [index]);

  useEffect(() => () => {
    if (snapTimer.current) clearTimeout(snapTimer.current);
  }, []);

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const i = Math.max(0, Math.min(values.length - 1, Math.round(e.nativeEvent.contentOffset.y / ITEM)));
    if (i !== current.current) {
      current.current = i;
      setCenter(i);
      tick();
      onChangeRef.current(values[i]);
    }
    // The web has no native snapping: settle on the nearest value once the scrolling stops.
    if (Platform.OS === 'web') {
      if (snapTimer.current) clearTimeout(snapTimer.current);
      snapTimer.current = setTimeout(() => ref.current?.scrollTo({ y: current.current * ITEM, animated: true }), 120);
    }
  }

  const pick = useRef((i: number) => {
    if (i === current.current) {
      const v = valuesRef.current[i];
      setDraft(v ? String(v) : '');
      return setTyping(true);
    }
    ref.current?.scrollTo({ y: i * ITEM, animated: true });
  });

  function typed(text: string) {
    if (!typing) return;
    setTyping(false);
    const n = Number(text.replace(',', '.'));
    if (!text.trim() || !Number.isFinite(n)) return;
    const i = nearest(values, n);
    current.current = i;
    setCenter(i);
    ref.current?.scrollTo({ y: i * ITEM, animated: false });
    onChangeRef.current(values[i]);
  }

  return (
    <View style={styles.wrap}>
      <View style={[styles.frame, { height: ITEM * VISIBLE }]}>
        <View pointerEvents="none" style={[styles.band, { top: PAD, backgroundColor: theme.backgroundSelected }]} />
        <ScrollView
          ref={ref}
          onLayout={() => ref.current?.scrollTo({ y: current.current * ITEM, animated: false })}
          onScroll={onScroll}
          scrollEventThrottle={16}
          snapToInterval={ITEM}
          decelerationRate="fast"
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingVertical: PAD }}
          style={Platform.OS === 'web' ? ({ overscrollBehavior: 'contain' } as object) : undefined}
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ text: format(values[center]) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => {
            const i = Math.max(0, Math.min(values.length - 1, current.current + (e.nativeEvent.actionName === 'increment' ? 1 : -1)));
            ref.current?.scrollTo({ y: i * ITEM, animated: true });
          }}>
          {values.map((v, i) => (
            <Item key={i} i={i} text={format(v)} dist={Math.min(3, Math.abs(i - center))} onPick={pick.current} />
          ))}
        </ScrollView>
        {typing && (
          <TextInput
            autoFocus
            value={draft}
            onChangeText={setDraft}
            keyboardType="decimal-pad"
            returnKeyType="done"
            selectTextOnFocus
            onSubmitEditing={() => typed(draft)}
            onBlur={() => typed(draft)}
            style={[styles.typing, { top: PAD, color: theme.text, backgroundColor: theme.card, borderColor: theme.accent }]}
          />
        )}
      </View>
      {label && (
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.label}>
          {label}
        </ThemedText>
      )}
    </View>
  );
}

const SIZES = [26, 20, 17, 15];
const FADES = [1, 0.55, 0.3, 0.15];

const Item = memo(function Item({ i, text, dist, onPick }: { i: number; text: string; dist: number; onPick: (i: number) => void }) {
  return (
    <Pressable onPress={() => onPick(i)} style={styles.item} accessible={false}>
      <ThemedText style={{ fontSize: SIZES[dist], lineHeight: ITEM, opacity: FADES[dist], fontWeight: dist === 0 ? 800 : 500, fontVariant: ['tabular-nums'] }}>
        {text}
      </ThemedText>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'stretch', gap: 2 },
  frame: { overflow: 'hidden' },
  band: { position: 'absolute', left: 4, right: 4, height: ITEM, borderRadius: Radius.medium },
  item: { height: ITEM, alignItems: 'center', justifyContent: 'center' },
  typing: { position: 'absolute', left: 4, right: 4, height: ITEM, borderRadius: Radius.medium, borderWidth: 2, textAlign: 'center', fontSize: 24, fontWeight: 800 },
  label: { textAlign: 'center' },
});
