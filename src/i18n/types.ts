import type { en } from './messages/en';

/** A message that depends on a count: "{count} day" / "{count} days" */
export interface Plural {
  readonly one: string;
  readonly other: string;
}

export type Messages = typeof en;
export type MessageKey = keyof Messages;

/** Keys of plain messages (for t) */
export type TextKey = {
  [K in MessageKey]: Messages[K] extends string ? K : never;
}[MessageKey];

/** Keys of count-dependent messages (for tp) */
export type PluralKey = {
  [K in MessageKey]: Messages[K] extends Plural ? K : never;
}[MessageKey];

/**
 * The shape every language must have: exactly the English keys, each a string
 * or a one/other pair like its English counterpart. A key missing from (or
 * added to) another language is a compile error.
 */
export type Dictionary = {
  readonly [K in MessageKey]: Messages[K] extends string ? string : Plural;
};

/** Values for {name} placeholders; numbers are formatted for the language */
export type Params = Record<string, string | number | null | undefined>;
