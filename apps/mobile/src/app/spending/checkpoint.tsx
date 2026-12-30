import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { Field, FormError, Input, SubmitButton, formStyles } from '../../ui/form';
import { useServices } from '../../ui/services';
import { usePalette } from '../../ui/theme';

/**
 * `mode=new` (Nytt oppgjør): a new period starts, after the last oppgjør. `mode=edit` (Rett dato):
 * fixes the date of the last one. Either way Fordeling counts from that day; earlier purchases
 * stay, only the household totals reset.
 */
export default function SharesCheckpoint() {
  const { spending, spendingPresenter: format } = useServices();
  const palette = usePalette();
  const params = useLocalSearchParams<{ mode?: string }>();
  const [date, setDate] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void spending.overview().then((overview) => {
      const from = overview.sharesFrom;
      const edit = params.mode === 'edit' && from !== null;
      setEditing(edit);
      setLast(from);
      setDate(format.dateInput(edit ? from : spending.today()));
    });
  }, [spending, format, params.mode]);

  const save = () => {
    if (date === null) {
      return;
    }
    const day = format.parseDate(date);
    if (day === null) {
      setError('Skriv datoen som dd.mm.åååå.');
      return;
    }
    if (!editing && last !== null && day <= last) {
      setError(`Et nytt oppgjør må være etter det forrige (${format.date(last)}).`);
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
      <Stack.Screen options={{ title: editing ? 'Rett dato' : 'Nytt oppgjør' }} />
      <Field
        label="Ny periode fra"
        hint={
          editing
            ? 'Retter datoen på siste oppgjør, hvis den ble feil. Det lages ikke et nytt.'
            : 'Etter at dere har overført mellom dere. Fordeling starter på null fra denne dagen; kjøpene før blir stående.'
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
      <SubmitButton
        label={editing ? 'Lagre dato' : 'Lagre nytt oppgjør'}
        busy={busy}
        onPress={save}
      />
      <Text style={{ color: palette.muted }}>
        Bonusmål og kjøpshistorikken endres ikke — bare hva Fordeling viser.
      </Text>
    </ScrollView>
  );
}
