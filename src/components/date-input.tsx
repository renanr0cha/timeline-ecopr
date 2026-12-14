import React from 'react';
import { TextInput, TextInputProps } from 'react-native';

import { t } from '../i18n';
import { applyDateInputEdit } from '../utils/date-input';

export interface DateInputProps extends Omit<TextInputProps, 'value' | 'onChangeText'> {
  /** The field's text: a (partial) `YYYY-MM-DD`, or empty */
  value: string;
  /** Called with the reformatted text after every edit */
  onChangeText: (text: string) => void;
}

/**
 * A `YYYY-MM-DD` text field. Digits only, with the dashes added as you type.
 *
 * A plain controlled TextInput: each edit is formatted once, in the change
 * handler, and handed to the parent. Nothing is synced back in an effect, so a
 * fast delete-and-retype cannot start an update loop (the cause of the
 * "Maximum update depth exceeded" crash with react-native-mask-text).
 */
export function DateInput({
  value,
  onChangeText,
  placeholder = t('common.datePlaceholder'),
  placeholderTextColor = '#6C757D',
  keyboardType = 'numeric',
  ...props
}: DateInputProps) {
  return (
    <TextInput
      autoCorrect={false}
      spellCheck={false}
      {...props}
      value={value}
      onChangeText={(text) => onChangeText(applyDateInputEdit(value, text))}
      placeholder={placeholder}
      placeholderTextColor={placeholderTextColor}
      keyboardType={keyboardType}
    />
  );
}
