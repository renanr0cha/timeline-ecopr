import React from 'react';
import { Text, View } from 'react-native';

import { t } from '../../i18n';
import { barItemA11yLabel } from '../../utils/a11y';

export interface BarListItem {
  key: string;
  /** Row label, e.g. "Mar 2026" */
  label: string;
  /** Bar length; null draws no bar (use valueText to say why) */
  value: number | null;
  /** Text shown at the end of the row, e.g. "62 days" */
  valueText: string;
  /** Optional second line under the label, e.g. "14 people · 48–75 days" */
  detail?: string;
  /** Marks the user's own row; shown with a "You" tag as well as colour */
  highlighted?: boolean;
  /** Optional range drawn behind the bar (e.g. 25th–75th percentile) */
  rangeStart?: number;
  rangeEnd?: number;
}

interface BarListProps {
  items: BarListItem[];
  /** Sentence describing the chart for screen readers */
  accessibilityLabel: string;
}

// Room for the longest short label ("déc. 2026", "juill.–sept. 2026") before the value
const LABEL_MIN_WIDTH = 72;
const BAR = '#64748b'; // slate-500
const BAR_HIGHLIGHT = '#D10024'; // maple-red
// Drawn over the bar and the empty track, so it reads on both
const RANGE = 'rgba(15, 23, 42, 0.22)';

/**
 * Horizontal bar list: one row per category, value labelled on every row.
 *
 * Used instead of a chart library because the rows are text first: every
 * value is readable without colour, scales with the system font size, and is
 * announced by screen readers row by row.
 */
export function BarList({ items, accessibilityLabel }: BarListProps) {
  const max = Math.max(1, ...items.map((item) => Math.max(item.value ?? 0, item.rangeEnd ?? 0)));
  const pct = (n: number) => `${Math.max(0, Math.min(100, (n / max) * 100))}%` as const;

  return (
    <View accessibilityLabel={accessibilityLabel}>
      {items.map((item) => (
        <View
          key={item.key}
          className="py-2"
          accessible
          accessibilityLabel={barItemA11yLabel(item)}>
          {/*
            The label (a date, month or quarter, with the "You" tag) keeps its
            width; the value takes the rest and wraps. A long value ("aucune
            estimation (IRCC a indiqué…)") must never squeeze the label to zero
            width, which wrapped it one letter per line and made the row tall.
          */}
          <View className="mb-1 flex-row items-start">
            <View className="shrink-0 flex-row items-center" style={{ minWidth: LABEL_MIN_WIDTH }}>
              <Text
                className={`text-sm text-text-primary ${item.highlighted ? 'font-bold' : 'font-medium'}`}>
                {item.label}
              </Text>
              {item.highlighted && (
                <View className="ml-2 rounded-full bg-maple-red px-2 py-0.5">
                  <Text className="text-xs font-semibold text-white">{t('chart.you')}</Text>
                </View>
              )}
            </View>
            <Text
              className={`ml-3 flex-1 text-right text-sm text-text-primary ${item.highlighted ? 'font-bold' : 'font-medium'}`}>
              {item.valueText}
            </Text>
          </View>

          <View className="h-3 justify-center rounded-full bg-[#f1f5f9]">
            {item.value !== null && (
              <View
                className="h-2 rounded-r-full"
                style={{
                  width: pct(item.value),
                  minWidth: 2,
                  backgroundColor: item.highlighted ? BAR_HIGHLIGHT : BAR,
                }}
              />
            )}
            {item.rangeStart !== undefined && item.rangeEnd !== undefined && (
              <View
                className="absolute h-3 rounded-sm"
                style={{
                  left: pct(item.rangeStart),
                  width: pct(item.rangeEnd - item.rangeStart),
                  backgroundColor: RANGE,
                }}
              />
            )}
          </View>

          {!!item.detail && <Text className="mt-1 text-xs text-text-tertiary">{item.detail}</Text>}
        </View>
      ))}
    </View>
  );
}
