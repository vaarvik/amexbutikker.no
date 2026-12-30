import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { Field, FormError, Input, SubmitButton, formStyles } from '../../ui/form';
import { useServices } from '../../ui/services';
import { usePalette } from '../../ui/theme';

/**
 * `mode=new`: adds an oppgjør. A day after the last one starts the period now; an earlier day is
 * a historic oppgjør that splits an old period. `mode=edit&date=…`: corrects that oppgjør's day.
 * Purchases stay either way; only how Fordeling groups them changes.
 */
export default function SharesCheckpoint() {
  const { spending, spendingPresenter: format } = useServices();
  const palette = usePalette();
  const params = useLocalSearchParams<{ mode?: string; date?: string }>();
  const [date, setDate] = useState<string | null>(null);
  const [days, setDays] = useState<readonly string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const editing = params.mode === 'edit' && typeof params.date === 'string' ? params.date : null;

  useEffect(() => {
    void spending.overview().then((overview) => {
      setDays(overview.periods.flatMap((period) => period.from ?? []));
      setDate(format.dateInput(editing ?? spending.today()));
    });
  }, [spending, format, editing]);

  const save = () => {
    if (date === null) {
      return;
    }
    const day = format.parseDate(date);
    if (day === null) {
      setError('Skriv datoen som dd.mm.åååå.');
      return;
    }
    if (day !== editing && days.includes(day)) {
      setError(`Det er allerede et oppgjør ${format.date(day)}.`);
      return;
    }
    setBusy(true);
    (editing === null ? spending.addCheckpoint(day) : spending.moveCheckpoint(editing, day))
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

  const lastDay = days.at(-1);
  return (
    <ScrollView contentContainerStyle={formStyles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: editing === null ? 'Nytt oppgjør' : 'Rett dato' }} />
      <Field
        label={editing === null ? 'Dagen dere gjorde opp' : 'Riktig dag'}
        hint={
          editing !== null
            ? `Flytter oppgjøret ${format.date(editing)}. Det lages ikke et nytt.`
            : lastDay === undefined
              ? 'Fordeling starter på null fra denne dagen. Kjøpene før blir stående.'
              : `Etter ${format.date(lastDay)} starter en ny periode nå. En tidligere dag legges inn som et gammelt oppgjør.`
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
        label={editing === null ? 'Lagre oppgjør' : 'Lagre dato'}
        busy={busy}
        onPress={save}
      />
      <Text style={{ color: palette.muted }}>
        Bonusmål og kjøpshistorikken endres ikke, bare hvordan Fordeling deler opp kjøpene.
      </Text>
    </ScrollView>
  );
}
