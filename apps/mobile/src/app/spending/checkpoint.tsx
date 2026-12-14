import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { Field, FormError, Input, SubmitButton, formStyles } from '../../ui/form';
import { useServices } from '../../ui/services';
import { usePalette } from '../../ui/theme';

/**
 * "Marker oppgjør": Fordeling starts on the given day. Earlier purchases stay on the phone and
 * still count for bonusmål; only the household totals go back to zero so you can settle again.
 */
export default function SharesCheckpoint() {
  const { spending, spendingPresenter: format } = useServices();
  const palette = usePalette();
  const [date, setDate] = useState(() => format.dateInput(spending.today()));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = () => {
    const day = format.parseDate(date);
    if (day === null) {
      setError('Skriv datoen som dd.mm.åååå.');
      return;
    }
    setBusy(true);
    spending
      .setSharesCheckpoint(day)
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
      <Field
        label="Ny periode fra"
        hint="Etter at dere har overført mellom dere. Kjøp før denne dagen blir stående, men teller ikke i Fordeling."
      >
        <Input
          value={date}
          onChangeText={setDate}
          keyboardType="numbers-and-punctuation"
          placeholder="14.12.2026"
          autoFocus
        />
      </Field>
      <FormError message={error} />
      <SubmitButton label="Marker oppgjør" busy={busy} onPress={save} />
      <Text style={{ color: palette.muted }}>
        Bonusmål og kjøpshistorikken endres ikke — bare hva Fordeling viser.
      </Text>
    </ScrollView>
  );
}
