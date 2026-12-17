// Compare digit runs as strings: no rounding, arithmetic, or time inference.
export function digitRuns(text: string): string[] {
  return [...new Set((text.match(/\d+/g) ?? []).map((digits) => digits.replace(/^0+(?=\d)/, "")))];
}

// OG8: dictation writes small numbers as words ("chapter two"), and the organiser writes them as
// digits. Only this fixed list verifies a digit; it never makes a number the user did not say.
const CARDINALS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
  "twenty"];
const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth",
  "tenth"];
const WORD_DIGITS = new Map<string, string>([
  ...CARDINALS.map((word, index) => [word, String(index + 1)] as [string, string]),
  ...ORDINALS.map((word, index) => [word, String(index + 1)] as [string, string]),
]);

export function spokenNumbers(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  return [...new Set(words.flatMap((word) => WORD_DIGITS.get(word) ?? []))];
}

export function unverifiedNumbers(written: string, source: string): string[] {
  const said = new Set([...digitRuns(source), ...spokenNumbers(source)]);
  return digitRuns(written).filter((number) => !said.has(number));
}
