import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Purchase, PurchaseSplit } from '../spending/spending.model';
import { Choice, Field, Input } from './form';
import { SPLIT_OPTIONS } from './members';
import { useServices } from './services';
import { usePalette } from './theme';

/**
 * Right after a card payment: whether it was private or shared (saved on tap) and a note (saved
 * when the field is left). The same as tapping the purchase in Bonus.
 */
export function PurchaseDetails(props: { readonly purchase: Purchase }) {
  const { spending, households } = useServices();
  const palette = usePalette();
  const { purchase } = props;
  const [split, setSplit] = useState<PurchaseSplit>(purchase.split);
  const [note, setNote] = useState(purchase.note ?? '');
  const [saved, setSaved] = useState(purchase.note ?? '');
  const [error, setError] = useState<string | null>(null);

  const save = (next: { readonly split: PurchaseSplit; readonly note: string }) => {
    setError(null);
    spending
      .updatePurchase(purchase.id, {
        paidBy: purchase.paidBy,
        split: next.split,
        note: next.note.trim() === '' ? null : next.note,
      })
      .then(() => {
        setSaved(next.note);
        void households.sync().catch(() => undefined);
      })
      .catch(() => {
        setError('Kunne ikke lagre. Prøv igjen.');
      });
  };

  return (
    <View style={styles.box}>
      <Field label="Hvem er det for">
        <Choice
          value={split}
          options={SPLIT_OPTIONS}
          onChange={(next: PurchaseSplit) => {
            setSplit(next);
            save({ split: next, note });
          }}
        />
      </Field>
      <Field label="Notat (valgfritt)">
        <Input
          value={note}
          onChangeText={setNote}
          placeholder="Hva var det?"
          returnKeyType="done"
          onEndEditing={() => {
            if (note !== saved) {
              save({ split, note });
            }
          }}
        />
      </Field>
      {error === null ? null : <Text style={{ color: palette.muted }}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({ box: { gap: 12 } });
