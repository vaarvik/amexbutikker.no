import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Purchase, PurchasePortion, PurchaseSplit } from '../spending/spending.model';
import { Choice, Field, Input } from './form';
import { householdPeople, splitOptions } from './members';
import { SplitPortions, portionTexts, portionsOf } from './split-portions';
import type { PortionTexts, SplitPerson } from './split-portions';
import { useServices } from './services';
import { usePalette } from './theme';

/**
 * Right after a card payment: Privat or Felles (saved on tap, which answers the purchase) and a
 * note (saved when the field is left). Unanswered, the purchase stays "Ikke valgt", and a
 * reminder comes once.
 */
export function PurchaseDetails(props: { readonly purchase: Purchase }) {
  const { spending, households, purchaseReminder, spendingPresenter: format } = useServices();
  const palette = usePalette();
  const { purchase } = props;
  const [split, setSplit] = useState<PurchaseSplit | null>(
    purchase.unconfirmed === true ? null : purchase.split,
  );
  const [note, setNote] = useState(purchase.note ?? '');
  const [saved, setSaved] = useState(purchase.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [people, setPeople] = useState<readonly SplitPerson[]>([]);
  const [parts, setParts] = useState<PortionTexts>({});
  // Split is saved with its own button once the parts add up.
  const [splitSaved, setSplitSaved] = useState(purchase.split === 'split');

  useEffect(() => {
    void spending.overview().then((overview) => {
      setPeople(householdPeople(overview.me, overview.members, purchase.paidBy));
    });
  }, [spending, purchase.paidBy]);

  const save = (next: {
    readonly split: PurchaseSplit | null;
    readonly note: string;
    readonly portions?: readonly PurchasePortion[];
  }) => {
    setError(null);
    spending
      .updatePurchase(purchase.id, {
        paidBy: purchase.paidBy,
        split: next.split ?? purchase.split,
        ...(next.portions === undefined ? {} : { portions: next.portions }),
        note: next.note.trim() === '' ? null : next.note,
        ...(next.split === null ? {} : { confirmed: true as const }),
      })
      .then(() => {
        setSaved(next.note);
        if (next.split === 'split') {
          setSplitSaved(true);
        }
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
          options={splitOptions(people.length)}
          onChange={(next) => {
            if (next === 'none') {
              return;
            }
            setSplit(next);
            if (next === 'split') {
              setSplitSaved(false);
              setParts(portionTexts(people, purchase.portions, purchase.amountNok));
              return;
            }
            save({ split: next, note });
          }}
        />
      </Field>
      {split === 'split' ? (
        <>
          <SplitPortions
            people={people}
            totalNok={purchase.amountNok}
            texts={parts}
            onChange={(next) => {
              setParts(next);
              setSplitSaved(false);
            }}
          />
          {splitSaved ? (
            <Text style={{ color: palette.muted }}>Delingen er lagret.</Text>
          ) : (
            <Pressable
              onPress={() => {
                const portions = portionsOf(people, parts, purchase.amountNok, (text) =>
                  format.parseAmount(text),
                );
                if (portions === null) {
                  setError(`Delene må bli ${format.amount(purchase.amountNok)} til sammen.`);
                  return;
                }
                save({ split: 'split', note, portions });
              }}
              accessibilityRole="button"
              style={[styles.button, { backgroundColor: palette.accent }]}
            >
              <Text style={[styles.buttonText, { color: palette.onAccent }]}>Lagre deling</Text>
            </Pressable>
          )}
        </>
      ) : null}
      <Field label="Notat (valgfritt)">
        <Input
          value={note}
          onChangeText={setNote}
          placeholder="Hva var det?"
          returnKeyType="done"
          onEndEditing={() => {
            if (note !== saved) {
              // An unsaved Split waits for Lagre deling; the note goes alone.
              save({ split: split === 'split' && !splitSaved ? null : split, note });
            }
          }}
        />
      </Field>
      {error === null ? null : <Text style={{ color: palette.muted }}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 12 },
  button: { borderRadius: 12, paddingVertical: 12, alignItems: 'center', minHeight: 44 },
  buttonText: { fontSize: 16, fontWeight: '700' },
});
