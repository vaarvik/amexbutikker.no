import { StyleSheet, Text, View } from 'react-native';
import type { PurchasePortion } from '../spending/spending.model';
import { Field, Input } from './form';
import { useServices } from './services';
import { usePalette } from './theme';

/** One person who can get a part of a Split purchase. */
export interface SplitPerson {
  readonly id: string;
  readonly label: string;
}

/** What each person's field says, by member id. */
export type PortionTexts = Readonly<Record<string, string>>;

/**
 * Split: one amount per person. With two people, typing one part fills in the other as the rest.
 * The parent saves once `portionsOf` gives parts that add up to the amount.
 */
export function SplitPortions(props: {
  readonly people: readonly SplitPerson[];
  readonly totalNok: number | null;
  readonly texts: PortionTexts;
  readonly onChange: (texts: PortionTexts) => void;
}) {
  const { spendingPresenter: format } = useServices();
  const palette = usePalette();
  const { people, totalNok, texts, onChange } = props;
  const parts = people.map((person) =>
    kroner(texts[person.id] ?? '', (text) => format.parseAmount(text)),
  );
  const sum = parts.reduce<number>((total, part) => total + (part ?? 0), 0);
  const left = totalNok === null ? null : totalNok - sum;

  const change = (id: string, text: string) => {
    const next: Record<string, string> = { ...texts, [id]: text };
    const other = people.find((person) => person.id !== id);
    const part = kroner(text, (text) => format.parseAmount(text));
    if (people.length === 2 && other !== undefined && totalNok !== null && part !== null) {
      next[other.id] = String(Math.max(totalNok - part, 0));
    }
    onChange(next);
  };

  return (
    <View style={styles.box}>
      {people.map((person) => (
        <Field key={person.id} label={`${person.label} sin del (kr)`}>
          <Input
            value={texts[person.id] ?? ''}
            onChangeText={(text) => {
              change(person.id, text);
            }}
            keyboardType="decimal-pad"
            placeholder="0"
          />
        </Field>
      ))}
      {left === null || left === 0 ? null : (
        <Text style={{ color: palette.muted }}>
          {left > 0
            ? `${format.amount(left)} igjen å fordele.`
            : `${format.amount(-left)} for mye. Delene må bli ${format.amount(totalNok ?? 0)}.`}
        </Text>
      )}
    </View>
  );
}

/** The parts typed, or null while they do not add up to `totalNok` or one is unreadable. */
export function portionsOf(
  people: readonly SplitPerson[],
  texts: PortionTexts,
  totalNok: number | null,
  parseAmount: (text: string) => number | null,
): readonly PurchasePortion[] | null {
  const portions: PurchasePortion[] = [];
  for (const person of people) {
    const part = kroner(texts[person.id] ?? '', parseAmount);
    if (part === null) {
      return null;
    }
    portions.push({ memberId: person.id, amountNok: part });
  }
  const sum = portions.reduce((total, portion) => total + portion.amountNok, 0);
  return totalNok !== null && sum === totalNok ? portions : null;
}

/** What a purchase's parts look like in the fields; an even split when it has none. */
export function portionTexts(
  people: readonly SplitPerson[],
  portions: readonly PurchasePortion[] | undefined,
  totalNok: number,
): PortionTexts {
  if (portions !== undefined) {
    return Object.fromEntries(
      people.map((person) => [
        person.id,
        String(portions.find((portion) => portion.memberId === person.id)?.amountNok ?? 0),
      ]),
    );
  }
  const even = Math.floor(totalNok / Math.max(people.length, 1));
  return Object.fromEntries(
    people.map((person, index) => [
      person.id,
      // The first takes the kroner an even split leaves over.
      String(index === 0 ? totalNok - even * (people.length - 1) : even),
    ]),
  );
}

/** Empty is zero; otherwise whole kroner as the presenter reads them, or null. */
function kroner(text: string, parseAmount: (text: string) => number | null): number | null {
  const trimmed = text.trim();
  return trimmed === '' || /^0+$/u.test(trimmed) ? 0 : parseAmount(trimmed);
}

const styles = StyleSheet.create({ box: { gap: 12 } });
