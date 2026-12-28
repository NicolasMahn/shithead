import type { TableOptions } from '../../game/options';

type Rule = Exclude<keyof TableOptions, 'players'>;

/** The rules a table can choose, in the order of their cards. */
export const RULES: readonly { rule: Rule; name: string; short: string }[] = [
  { rule: 'invisibleThree', name: '3 ist unsichtbar', short: '3 unsichtbar' },
  { rule: 'lowerSeven', name: 'Auf 7 nur 7 oder niedriger', short: '7 oder niedriger' },
  { rule: 'skippingEight', name: '8 lässt aussetzen', short: '8 setzt aus' },
  { rule: 'turningJack', name: 'Bube dreht die Richtung', short: 'Bube dreht' },
  { rule: 'throwingIn', name: 'Bomben auch, wenn man nicht dran ist', short: 'Reinwerfen' },
  {
    rule: 'openToWatchers',
    name: 'Wer raus ist, sieht alle Karten',
    short: 'Zuschauer sehen alles',
  },
];

/** What a table agreed on, in one line. */
export function rulesSummary(options: TableOptions): string {
  const chosen = RULES.filter(({ rule }) => options[rule]).map(({ short }) => short);
  return ['2 setzt zurück', '10 verbrennt', ...chosen].join('\u00a0· ');
}
