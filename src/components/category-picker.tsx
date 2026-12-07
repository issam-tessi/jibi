import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Chip } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useCategoryColor, useTheme } from '@/hooks/use-theme';
import { rootCategoryId, subcategoriesOf, topCategories, type Category } from '@/providers/finance-provider';

type Props = {
  /** Every category, subcategories included: the picker sorts them out. */
  categories: Category[];
  value: string | null;
  onChange: (id: string | null) => void;
  /** Show a "Sort later" tile that maps to null. */
  allowLater?: boolean;
};

/**
 * Grid of top-level category tiles (emoji + name, colored ring when selected). When the selected category
 * has subcategories, a row of chips under the grid narrows it down (or keeps the whole category).
 */
export function CategoryPicker({ categories, value, onChange, allowLater }: Props) {
  const theme = useTheme();
  const colorFor = useCategoryColor();
  const root = rootCategoryId(categories, value);
  const subs = root ? subcategoriesOf(categories, root) : [];
  const rootCategory = categories.find((c) => c.id === root);

  const tiles = [
    ...(allowLater ? [{ id: null, icon: '⏳', name: 'Sort later', color: theme.unsorted }] : []),
    ...topCategories(categories).map((c) => ({ id: c.id, icon: c.icon, name: c.name, color: colorFor(c.color_slot) })),
  ];

  return (
    <View style={styles.wrap}>
      <View style={styles.grid}>
        {tiles.map((t) => {
          const selected = root === t.id;
          return (
            <Pressable
              key={t.id ?? 'later'}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onChange(t.id)}
              style={({ pressed }) => [
                styles.tile,
                {
                  backgroundColor: selected ? t.color + '22' : theme.backgroundElement,
                  borderColor: selected ? t.color : 'transparent',
                },
                pressed && styles.pressed,
              ]}>
              <ThemedText style={styles.icon}>{t.icon}</ThemedText>
              <ThemedText type="small" numberOfLines={1}>
                {t.name}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {rootCategory && subs.length > 0 && (
        <View style={styles.subs}>
          <Chip label={`${rootCategory.icon} All ${rootCategory.name}`} selected={value === rootCategory.id} onPress={() => onChange(rootCategory.id)} />
          {subs.map((s) => (
            <Chip key={s.id} label={`${s.icon} ${s.name}`} selected={value === s.id} onPress={() => onChange(s.id)} />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  subs: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  tile: {
    width: '31%',
    flexGrow: 1,
    alignItems: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.one,
    borderRadius: Radius.medium,
    borderWidth: 2,
  },
  icon: { fontSize: 24, lineHeight: 30 },
  pressed: { opacity: 0.7 },
});
