import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { Purchase, PurchaseSplit } from '../../spending/spending.model';
import type { PurchaseUpdate, SpendingOverview } from '../../spending/spending.ports';
import { Choice, Field, FormError, Input, SubmitButton, formStyles } from '../../ui/form';
import { householdPeople, splitOptions } from '../../ui/members';
import { SplitPortions, portionTexts, portionsOf } from '../../ui/split-portions';
import type { PortionTexts } from '../../ui/split-portions';
import { useServices } from '../../ui/services';
import { usePalette } from '../../ui/theme';

/**
 * Tap a purchase in Bonus: who paid it and whether it is shared (saved on every tap), and its
 * amount, date, place and note (saved with Lagre).
 */
export default function PurchaseSplitScreen() {
  const { spending, households, purchaseReminder, spendingPresenter: format } = useServices();
  const palette = usePalette();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [overview, setOverview] = useState<SpendingOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [merchant, setMerchant] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  // Split is saved with Lagre, once the parts add up; Felles and Privat on tap.
  const [splitting, setSplitting] = useState(false);
  const [parts, setParts] = useState<PortionTexts>({});

  useEffect(() => {
    void spending.overview().then((next) => {
      setOverview(next);
      const found = next.purchases.find((each) => each.id === id);
      if (found !== undefined) {
        setAmount(String(found.amountNok));
        setDate(format.dateInput(found.date));
        setMerchant(found.merchant ?? '');
        setNote(found.note ?? '');
        if (found.split === 'split') {
          setSplitting(true);
          setParts(
            portionTexts(
              householdPeople(next.me, next.members, found.paidBy),
              found.portions,
              found.amountNok,
            ),
          );
        }
      }
    });
  }, [spending, id, format]);

  if (overview === null) {
    return null;
  }
  const purchase: Purchase | undefined = overview.purchases.find((each) => each.id === id);
  if (purchase === undefined) {
    return (
      <View style={formStyles.content}>
        <Text style={{ color: palette.muted }}>Fant ikke kjøpet.</Text>
      </View>
    );
  }

  const people = householdPeople(overview.me, overview.members, purchase.paidBy);
  const payers = people.map((person) => ({ value: person.id, label: person.label }));

  const update = (change: PurchaseUpdate, done?: () => void) => {
    setError(null);
    spending
      .updatePurchase(purchase.id, change)
      .then((next) => {
        setOverview(next);
        if (change.confirmed === true) {
          void purchaseReminder.cancel(purchase.id);
        }
        void households.sync().catch(() => undefined);
        done?.();
      })
      .catch(() => {
        setError('Kunne ikke lagre. Prøv igjen.');
        setBusy(false);
      });
  };

  const who = { paidBy: purchase.paidBy ?? overview.me, split: purchase.split };

  const save = () => {
    const amountNok = format.parseAmount(amount);
    const day = format.parseDate(date);
    if (amountNok === null) {
      setError('Skriv beløpet i kroner, for eksempel 1 299.');
      return;
    }
    if (day === null) {
      setError('Skriv datoen som dd.mm.åååå.');
      return;
    }
    const portions = splitting
      ? portionsOf(people, parts, amountNok, (text) => format.parseAmount(text))
      : null;
    if (splitting && portions === null) {
      setError(`Delene må bli ${format.amount(amountNok)} til sammen.`);
      return;
    }
    setBusy(true);
    update(
      {
        ...who,
        ...(portions === null
          ? {}
          : { split: 'split' as const, portions, confirmed: true as const }),
        amountNok,
        date: day,
        merchant: merchant.trim() === '' ? null : merchant,
        note: note.trim() === '' ? null : note,
      },
      () => {
        router.back();
      },
    );
  };

  return (
    <ScrollView contentContainerStyle={formStyles.content} keyboardShouldPersistTaps="handled">
      <Field label="Betalt av">
        <Choice
          value={purchase.paidBy ?? ''}
          options={payers}
          onChange={(paidBy) => {
            update({ paidBy, split: purchase.split });
          }}
        />
      </Field>
      <Field
        label="Hvem er det for"
        {...(purchase.unconfirmed === true ? { hint: 'Ikke valgt ennå.' } : {})}
      >
        <Choice<PurchaseSplit | 'none'>
          value={splitting ? 'split' : purchase.unconfirmed === true ? 'none' : purchase.split}
          options={splitOptions(people.length)}
          onChange={(split) => {
            if (split === 'split') {
              if (!splitting) {
                setParts(
                  portionTexts(
                    people,
                    purchase.portions,
                    format.parseAmount(amount) ?? purchase.amountNok,
                  ),
                );
              }
              setSplitting(true);
            } else if (split !== 'none') {
              setSplitting(false);
              update({ paidBy: who.paidBy, split, confirmed: true });
            }
          }}
        />
      </Field>
      {splitting ? (
        <SplitPortions
          people={people}
          totalNok={format.parseAmount(amount)}
          texts={parts}
          onChange={setParts}
        />
      ) : null}
      <Field label="Beløp (kr)">
        <Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      </Field>
      <Field label="Dato">
        <Input value={date} onChangeText={setDate} keyboardType="numbers-and-punctuation" />
      </Field>
      <Field label="Hva (valgfritt)">
        <Input
          value={merchant}
          onChangeText={setMerchant}
          placeholder="Middag, Kiwi, flybilletter …"
        />
      </Field>
      <Field label="Notat (valgfritt)">
        <Input value={note} onChangeText={setNote} placeholder="Hva var det?" />
      </Field>
      <FormError message={error} />
      <SubmitButton label="Lagre" busy={busy} onPress={save} />
    </ScrollView>
  );
}
