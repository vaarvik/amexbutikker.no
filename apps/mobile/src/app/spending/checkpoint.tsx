import { Stack, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { Field, FormError, Input, SubmitButton, formStyles } from '../../ui/form';
import { useServices } from '../../ui/services';
import { usePalette } from '../../ui/theme';

/**
 * Set or change the oppgjør date: Fordeling starts on that day. Earlier purchases stay; only the
 * household totals reset so you can settle again (or fix a wrong date).
 */
export default function SharesCheckpoint() {
  const { spending, spendingPresenter: format } = useServices();
  const palette = usePalette();
  const [date, setDate] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void spending.overview().then((overview) => {
      const from = overview.sharesFrom;
      setEditing(from !== null);
      setDate(format.dateInput(from ?? spending.today()));
    });
  }, [spending, format]);

  const save = () => {
    if (date === null) {
      return;
    }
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

  if (date === null) {
    return <Stack.Screen options={{ title: 'Oppgjør' }} />;
  }

  return (
    <ScrollView contentContainerStyle={formStyles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: editing ? 'Endre oppgjør' : 'Marker oppgjør' }} />
      <Field
        label="Ny periode fra"
        hint={
          editing
            ? 'Endre datoen hvis oppgjøret ble markert feil. Kjøp før denne dagen teller ikke i Fordeling.'
            : 'Etter at dere har overført mellom dere. Kjøp før denne dagen blir stående, men teller ikke i Fordeling.'
        }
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
      <SubmitButton label={editing ? 'Lagre dato' : 'Marker oppgjør'} busy={busy} onPress={save} />
      <Text style={{ color: palette.muted }}>
        Bonusmål og kjøpshistorikken endres ikke — bare hva Fordeling viser.
      </Text>
    </ScrollView>
  );
}
