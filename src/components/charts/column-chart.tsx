import React from 'react';
import { Text, View } from 'react-native';

export interface ColumnChartItem {
  key: string;
  /** Short label, e.g. "May 26" or "2024"; the first and last are printed */
  label: string;
  /** Column height; null draws a short dashed stub (no number published) */
  value: number | null;
  /** The value in words, e.g. "6 months left"; printed for the first and last columns */
  valueText: string;
}

interface ColumnChartProps {
  items: ColumnChartItem[];
  /** Sentence describing the whole chart for screen readers (include the latest value) */
  accessibilityLabel: string;
  /** Height of the tallest column */
  height?: number;
}

const COLUMN = '#94a3b8'; // slate-400
const COLUMN_LAST = '#334155'; // slate-700

/**
 * A small trend chart of vertical columns, oldest on the left, drawn with
 * plain Views (no chart library). It is a picture of the trend only: the first
 * and latest values are printed as text under it, the screen reader gets one
 * sentence (accessibilityLabel), and every value is available as text in the
 * list the screens show next to it. Works with 1 column and with 24 or more.
 */
export function ColumnChart({ items, accessibilityLabel, height = 64 }: ColumnChartProps) {
  if (items.length === 0) return null;
  const max = Math.max(1, ...items.map((item) => item.value ?? 0));
  const first = items[0];
  const last = items[items.length - 1];

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
      {/* justify-between: a few columns (28 wide at most) still span the axis, so
          the last one stands above its label at the right edge */}
      <View
        className="flex-row items-end justify-between border-b border-frost"
        style={{ height }}
        importantForAccessibility="no-hide-descendants">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <View
              key={item.key}
              className="mx-px flex-1 items-center justify-end"
              style={{ maxWidth: 28 }}>
              {item.value !== null ? (
                <View
                  className="w-full rounded-t-sm"
                  style={{
                    height: Math.max(2, (item.value / max) * height),
                    backgroundColor: isLast ? COLUMN_LAST : COLUMN,
                  }}
                />
              ) : (
                // No number for this update: a dashed outline instead of a column
                <View className="h-2 w-full rounded-t-sm border border-dashed border-text-tertiary" />
              )}
            </View>
          );
        })}
      </View>
      <View
        className="mt-1 flex-row justify-between"
        importantForAccessibility="no-hide-descendants">
        <View className="mr-2 flex-1">
          <Text className="text-xs text-text-tertiary">{first.label}</Text>
          <Text className="text-xs font-medium text-text-primary">{first.valueText}</Text>
        </View>
        {items.length > 1 && (
          <View className="flex-1 items-end">
            <Text className="text-xs text-text-tertiary">{last.label}</Text>
            <Text className="text-right text-xs font-semibold text-text-primary">
              {last.valueText}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}
