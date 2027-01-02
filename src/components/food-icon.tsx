import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { FOOD_ART } from '@/components/food-art';
import { ThemedText } from '@/components/themed-text';
import { Card, Input } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { FOOD_ICONS, matchIcon } from '@/lib/food-icons';

/** A food drawing. Decorative: the name next to it says what it is. */
export function FoodIcon({ id, size }: { id: string; size: number }) {
  const body = FOOD_ART[id] ?? FOOD_ART.plate;
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{ width: size, height: size }}>
      <SvgXml xml={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${body}</svg>`} width={size} height={size} />
    </View>
  );
}

const GROUPS = [...new Set(FOOD_ICONS.map((i) => i.group))];

/** All drawings by group, with a search that knows the same words as the matching. */
export function FoodIconPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const text = query.trim().toLowerCase();
  const match = text ? matchIcon(text) : null;
  const found = FOOD_ICONS.filter((i) => !text || i.id === match || i.label.toLowerCase().includes(text) || [...i.words, ...i.phrases].some((w) => w.startsWith(text)));
  return (
    <Card style={styles.card}>
      <Input placeholder="Search: brik, pasta, coffee…" value={query} onChangeText={setQuery} accessibilityLabel="Search icons" />
      {found.length === 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          No drawing for that yet.
        </ThemedText>
      )}
      {GROUPS.map((group) => {
        const icons = found.filter((i) => i.group === group);
        if (!icons.length) return null;
        return (
          <View key={group} style={styles.group}>
            <ThemedText type="small" themeColor="textSecondary">
              {group}
            </ThemedText>
            <View style={styles.grid}>
              {icons.map((i) => (
                <Pressable
                  key={i.id}
                  onPress={() => onChange(i.id)}
                  accessibilityRole="button"
                  accessibilityLabel={i.label}
                  accessibilityState={{ selected: value === i.id }}
                  style={[styles.choice, value === i.id && { backgroundColor: theme.backgroundSelected }]}>
                  <FoodIcon id={i.id} size={40} />
                  <ThemedText type="small" numberOfLines={2} style={styles.label}>
                    {i.label}
                  </ThemedText>
                </Pressable>
              ))}
            </View>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.three },
  group: { gap: Spacing.two },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  // Four in a row.
  choice: { width: '25%', alignItems: 'center', gap: Spacing.one, padding: Spacing.one, borderRadius: Radius.medium },
  label: { textAlign: 'center', fontSize: 11, lineHeight: 14 },
});
