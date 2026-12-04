import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { PackArt } from '@/components/cig-art';
import { ThemedText } from '@/components/themed-text';
import { Chip, Input, Segmented } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { CIGS_PER_PACK, allBrands, brandById, customBrandId, perPackPrice } from '@/lib/cigarettes';
import { formatMoney } from '@/lib/money';
import { useCigarettes, type CigPack } from '@/providers/cigarette-provider';

/** What a cigarette payment bought: whole packs, or a number of loose cigarettes. */
export type CigPurchase = { brand: string; mode: 'packs' | 'loose'; packs: number; loose: number; place: string };

/** Cigarettes this purchase adds to the stash. */
export const purchasedCigarettes = (p: CigPurchase) => (p.mode === 'loose' ? p.loose : p.packs * CIGS_PER_PACK);

const MAX_LOOSE = 1000;

/** Latest price paid for a pack of `brand`, preferring the same place. */
export function lastPackPrice(packs: CigPack[], brand: string, place: string) {
  const priced = packs.filter((p) => p.brand === brand && p.price_cents);
  const here = priced.find((p) => (p.place ?? '').toLowerCase() === place.trim().toLowerCase());
  const hit = here ?? priced[0];
  return hit ? { perPack: perPackPrice(hit)!, place: hit.place, samePlace: !!here } : null;
}

/** Brand, quantity (packs or loose) and place for a cigarette payment; suggests the amount from past purchases. */
export function CigPurchaseFields({
  value,
  onChange,
  currency,
  onSuggestAmount,
}: {
  value: CigPurchase;
  onChange: (next: CigPurchase) => void;
  currency: string;
  onSuggestAmount: (minor: number) => void;
}) {
  const theme = useTheme();
  const { packs } = useCigarettes();
  const [typing, setTyping] = useState(false);
  const [custom, setCustom] = useState('');
  const brands = allBrands([...packs.map((p) => p.brand), value.brand]);
  const places = [...new Set(packs.map((p) => p.place).filter((p): p is string => !!p))].slice(0, 6);
  const last = lastPackPrice(packs, value.brand, value.place);
  const count = purchasedCigarettes(value);

  const set = (patch: Partial<CigPurchase>) => {
    const next = { ...value, ...patch };
    onChange(next);
    const price = lastPackPrice(packs, next.brand, next.place);
    if (price) onSuggestAmount(Math.round((price.perPack / CIGS_PER_PACK) * purchasedCigarettes(next)));
  };

  function applyCustom() {
    const name = custom.trim();
    if (!name) return;
    set({ brand: customBrandId(name) });
    setTyping(false);
    setCustom('');
  }

  return (
    <View style={[styles.box, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="smallBold">🚬 Which cigarettes?</ThemedText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.brands}>
        {brands.map((b) => {
          const selected = b.id === value.brand;
          return (
            <Pressable
              key={b.id}
              onPress={() => set({ brand: b.id })}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={b.name}
              style={[styles.brand, { borderColor: selected ? theme.text : 'transparent', backgroundColor: theme.card }]}>
              <PackArt style={b.style} name={b.name} size={40} />
              <ThemedText type="small" numberOfLines={1} style={styles.brandName}>
                {b.name}
              </ThemedText>
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => setTyping(true)}
          accessibilityRole="button"
          accessibilityLabel="Another brand"
          style={[styles.brand, styles.other, { borderColor: typing ? theme.text : theme.border, backgroundColor: theme.card }]}>
          <ThemedText style={styles.otherIcon}>＋</ThemedText>
          <ThemedText type="small" numberOfLines={1} style={styles.brandName}>
            Other
          </ThemedText>
        </Pressable>
      </ScrollView>
      {typing && (
        <View style={styles.customRow}>
          <Input
            placeholder="Brand, e.g. Cristal"
            value={custom}
            onChangeText={setCustom}
            onSubmitEditing={applyCustom}
            returnKeyType="done"
            autoFocus
            maxLength={40}
            style={[styles.flex, { backgroundColor: theme.card }]}
          />
          <Chip label="Use" selected={!!custom.trim()} onPress={applyCustom} />
        </View>
      )}

      <Segmented
        options={[
          { value: 'packs', label: 'Packs' },
          { value: 'loose', label: 'Loose cigarettes' },
        ]}
        value={value.mode}
        onChange={(mode) => set({ mode })}
      />

      {value.mode === 'packs' ? (
        <View style={styles.qtyRow}>
          <ThemedText type="smallBold" style={styles.flex}>
            {value.packs} {value.packs === 1 ? 'pack' : 'packs'} · {count} cigarettes
          </ThemedText>
          <StepButton label="−" name="One pack fewer" disabled={value.packs <= 1} onPress={() => set({ packs: value.packs - 1 })} />
          <StepButton label="+" name="One pack more" disabled={value.packs >= 50} onPress={() => set({ packs: value.packs + 1 })} />
        </View>
      ) : (
        <View style={styles.qtyRow}>
          <ThemedText type="smallBold" style={styles.flex}>
            Cigarettes bought
          </ThemedText>
          <StepButton label="−" name="One cigarette fewer" disabled={value.loose <= 1} onPress={() => set({ loose: value.loose - 1 })} />
          <Input
            value={String(value.loose)}
            onChangeText={(t) => {
              const n = Math.min(MAX_LOOSE, Math.max(1, Number(t.replace(/\D/g, '')) || 1));
              set({ loose: n });
            }}
            keyboardType="number-pad"
            accessibilityLabel="Number of cigarettes bought"
            maxLength={4}
            selectTextOnFocus
            style={[styles.looseInput, { backgroundColor: theme.card }]}
          />
          <StepButton label="+" name="One cigarette more" disabled={value.loose >= MAX_LOOSE} onPress={() => set({ loose: value.loose + 1 })} />
        </View>
      )}

      <Input
        placeholder="Where? e.g. Kiosque Lafayette"
        value={value.place}
        onChangeText={(place) => onChange({ ...value, place })}
        onEndEditing={() => set({})}
        maxLength={80}
        style={{ backgroundColor: theme.card }}
      />
      {places.length > 0 && (
        <View style={styles.places}>
          {places.map((p) => (
            <Chip key={p} label={`📍 ${p}`} selected={p === value.place} onPress={() => set({ place: p })} />
          ))}
        </View>
      )}

      <ThemedText type="small" themeColor="textSecondary">
        {last
          ? `${last.samePlace ? 'Last time here' : `Last paid${last.place ? ` at ${last.place}` : ''}`}: ${formatMoney(last.perPack, currency)} a pack of ${brandById(value.brand).name}. `
          : ''}
        Type the amount you actually paid above; it’s only suggested, never forced.
      </ThemedText>
    </View>
  );
}

function StepButton({ label, name, onPress, disabled }: { label: string; name: string; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ disabled: !!disabled }}
      style={[styles.step, { backgroundColor: theme.card, opacity: disabled ? 0.35 : 1 }]}>
      <ThemedText type="smallBold">{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.large },
  brands: { gap: Spacing.two },
  brand: {
    width: 84,
    alignItems: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.two,
    borderRadius: Radius.medium,
    borderWidth: 2,
  },
  other: { justifyContent: 'center', borderStyle: 'dashed' },
  otherIcon: { fontSize: 24, lineHeight: 40 },
  brandName: { fontSize: 12, lineHeight: 16 },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  looseInput: { width: 64, textAlign: 'center' },
  step: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  places: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
