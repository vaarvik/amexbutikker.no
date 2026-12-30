import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import type { PurchaseSplit } from '../../spending/spending.model';
import { Choice, Field, FormError, Input, SubmitButton, formStyles } from '../../ui/form';
import { householdPeople, splitOptions } from '../../ui/members';
import { SplitPortions, portionTexts, portionsOf } from '../../ui/split-portions';
import type { PortionTexts, SplitPerson } from '../../ui/split-portions';
import { useServices } from '../../ui/services';
import { usePalette } from '../../ui/theme';

/** "Legg til kjøp": one purchase on the card, paid by this phone. Stored on the phone only. */
export default function AddPurchase() {
  const { spending, spendingPresenter: format } = useServices();
  const palette = usePalette();
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => format.dateInput(spending.today()));
  const [merchant, setMerchant] = useState('');
  const [split, setSplit] = useState<PurchaseSplit>('private');
  const [people, setPeople] = useState<readonly SplitPerson[]>([]);
  const [parts, setParts] = useState<PortionTexts>({});

  useEffect(() => {
    void spending.overview().then((overview) => {
      setPeople(householdPeople(overview.me, overview.members));
    });
  }, [spending]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    const portions =
      split === 'split'
        ? portionsOf(people, parts, amountNok, (text) => format.parseAmount(text))
        : null;
    if (split === 'split' && portions === null) {
      setError(`Delene må bli ${format.amount(amountNok)} til sammen.`);
      return;
    }
    setBusy(true);
    spending
      .addPurchase({
        date: day,
        amountNok,
        split,
        ...(portions === null ? {} : { portions }),
        ...(merchant.trim() === '' ? {} : { merchant: merchant.trim() }),
      })
      .then(() => {
        router.back();
      })
      .catch(() => {
        setError('Kunne ikke lagre. Prøv igjen.');
        setBusy(false);
      });
  };

  return (
    <ScrollView contentContainerStyle={formStyles.content} keyboardShouldPersistTaps="handled">
      <Field label="Beløp (kr)">
        <Input
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          placeholder="1 299"
          autoFocus
        />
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
      <Field label="Hvem er det for">
        <Choice
          value={split}
          options={splitOptions(people.length)}
          onChange={(next) => {
            if (next === 'split' && split !== 'split') {
              setParts(portionTexts(people, undefined, format.parseAmount(amount) ?? 0));
            }
            setSplit(next);
          }}
        />
      </Field>
      {split === 'split' ? (
        <SplitPortions
          people={people}
          totalNok={format.parseAmount(amount)}
          texts={parts}
          onChange={setParts}
        />
      ) : null}
      <FormError message={error} />
      <SubmitButton label="Lagre kjøp" busy={busy} onPress={save} />
      <Text style={{ color: palette.muted }}>Beløp lagres bare på telefonen din.</Text>
    </ScrollView>
  );
}
