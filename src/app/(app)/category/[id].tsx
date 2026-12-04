import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';

import { IconPicker } from '@/components/icon-picker';
import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Input } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useCategoryColor, useTheme } from '@/hooks/use-theme';
import { subcategoriesOf, useFinance, type Category } from '@/providers/finance-provider';

export default function EditCategoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { categories } = useFinance();
  const category = categories.find((c) => c.id === id);

  if (!category) {
    return (
      <Sheet title="Category">
        <ThemedText themeColor="textSecondary">This category no longer exists.</ThemedText>
      </Sheet>
    );
  }
  return <EditCategory category={category} />;
}

function EditCategory({ category }: { category: Category }) {
  const theme = useTheme();
  const { categories, updateCategory, deleteCategory, createCategory } = useFinance();
  const parent = category.parent_id ? categories.find((c) => c.id === category.parent_id) : undefined;
  const subs = parent ? [] : subcategoriesOf(categories, category.id);
  const color = useCategoryColor()(parent?.color_slot ?? category.color_slot);
  const [subName, setSubName] = useState('');
  const [name, setName] = useState(category.name);
  const [icon, setIcon] = useState(category.icon);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!name.trim()) return setError('Give it a name.');
    setBusy(true);
    setError(null);
    const err = await updateCategory(category.id, name, icon);
    setBusy(false);
    if (err) setError(/duplicate|UNIQUE/.test(err) ? `You already have a ${parent ? 'subcategory' : 'category'} with that name.` : err);
    else router.back();
  }

  async function addSub() {
    if (!subName.trim()) return setError('Give the subcategory a name, e.g. Protein shakes.');
    setBusy(true);
    setError(null);
    const err = await createCategory(subName, category.icon, category.id);
    setBusy(false);
    if (err) setError(/duplicate|UNIQUE/.test(err) ? `${category.name} already has a subcategory with that name.` : err);
    else setSubName('');
  }

  async function remove() {
    const message = subs.length
      ? `Its ${subs.length} subcategor${subs.length === 1 ? 'y goes' : 'ies go'} too, and their payments move back to “To sort”.`
      : 'Payments in it will move back to “To sort”.';
    const confirmed =
      Platform.OS === 'web'
        ? window.confirm(`Delete “${category.name}”? ${message}`)
        : await new Promise<boolean>((resolve) =>
            Alert.alert(`Delete “${category.name}”?`, message, [
              { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
              { text: 'Delete', style: 'destructive', onPress: () => resolve(true) },
            ])
          );
    if (!confirmed) return;
    const err = await deleteCategory(category.id);
    if (err) setError(err);
    else router.back();
  }

  return (
    <Sheet title={parent ? `Edit subcategory` : 'Edit category'}>
      <View style={styles.preview}>
        <View style={[styles.bubble, { backgroundColor: color + '26', borderColor: color }]}>
          <ThemedText style={styles.previewIcon}>{icon}</ThemedText>
        </View>
        <ThemedText type="smallBold" style={styles.previewName}>
          {name.trim() || 'Category'}
        </ThemedText>
        {parent && (
          <ThemedText type="small" themeColor="textSecondary">
            in {parent.icon} {parent.name}
          </ThemedText>
        )}
      </View>

      <Input placeholder="Name" value={name} onChangeText={setName} maxLength={60} onSubmitEditing={save} />
      <IconPicker value={icon} onChange={setIcon} />

      {!parent && (
        <Card style={styles.subs}>
          <ThemedText type="smallBold">Subcategories</ThemedText>
          {subs.length === 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              Split {category.name} into smaller groups, e.g. Gym → Supplements, Protein shakes.
            </ThemedText>
          )}
          {subs.map((s) => (
            <Pressable
              key={s.id}
              onPress={() => router.push({ pathname: '/category/[id]', params: { id: s.id } })}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${s.name}`}
              style={({ pressed }) => [styles.subRow, pressed && styles.pressed]}>
              <ThemedText>
                {s.icon} {s.name}
              </ThemedText>
              <ThemedText themeColor="textMuted">›</ThemedText>
            </Pressable>
          ))}
          <View style={styles.addRow}>
            <View style={styles.flex}>
              <Input placeholder="New subcategory" value={subName} onChangeText={setSubName} maxLength={60} onSubmitEditing={addSub} />
            </View>
            <Button title="Add" variant="secondary" disabled={busy} onPress={addSub} />
          </View>
        </Card>
      )}

      {error && (
        <ThemedText type="small" style={{ color: theme.expense }}>
          {error}
        </ThemedText>
      )}
      <Button title={busy ? 'Saving…' : 'Save changes'} disabled={busy} onPress={save} />
      <Button title={parent ? 'Delete subcategory' : 'Delete category'} variant="danger" disabled={busy} onPress={remove} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  preview: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two },
  bubble: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewIcon: { fontSize: 34, lineHeight: 42 },
  previewName: { fontSize: 18 },
  subs: { gap: Spacing.two },
  subRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
});
