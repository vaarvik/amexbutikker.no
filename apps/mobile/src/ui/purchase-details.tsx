import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Purchase, PurchaseSplit } from '../spending/spending.model';
import { Choice, Field, Input } from './form';
import { SPLIT_OPTIONS } from './members';
import { useServices } from './services';
import { usePalette } from './theme';

/**
 * Right after a card payment: Privat or Felles (saved on tap, which answers the purchase) and a
 * note (saved when the field is left). Unanswered, the purchase stays "Ikke valgt", and a
 * reminder comes once.
 */
export function PurchaseDetails(props: { readonly purchase: Purchase }) {
  const { spending, households, purchaseReminder } = useServices();
  const palette = usePalette();
  const { purchase } = props;
  const [split, setSplit] = useState<PurchaseSplit | null>(
    purchase.unconfirmed === true ? null : purchase.split,
  );
  const [note, setNote] = useState(purchase.note ?? '');
  const [saved, setSaved] = useState(purchase.note ?? '');
  const [error, setError] = useState<string | null>(null);

  const save = (next: { readonly split: PurchaseSplit | null; readonly note: string }) => {
    setError(null);
    spending
      .updatePurchase(purchase.id, {
        paidBy: purchase.paidBy,
        split: next.split ?? purchase.split,
        note: next.note.trim() === '' ? null : next.note,
        ...(next.split === null ? {} : { confirmed: true as const }),
      })
      .then(() => {
        setSaved(next.note);
        if (next.split !== null) {
          void purchaseReminder.cancel(purchase.id);
        }
        void households.sync().catch(() => undefined);
      })
      .catch(() => {
        setError('Kunne ikke lagre. Prøv igjen.');
      });
  };

  return (
    <View style={styles.box}>
      <Field
        label="Hvem er det for"
        {...(split === null
          ? { hint: 'Ikke valgt ennå. Du får en påminnelse om fem minutter.' }
          : {})}
      >
        <Choice<PurchaseSplit | 'none'>
          value={split ?? 'none'}
          options={SPLIT_OPTIONS}
          onChange={(next) => {
            if (next === 'none') {
              return;
            }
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
