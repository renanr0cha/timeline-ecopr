import React from 'react';
import { TextInput, TextInputProps } from 'react-native';

import { t } from '../i18n';

interface CodeInputProps extends Pick<
  TextInputProps,
  'autoFocus' | 'editable' | 'onSubmitEditing' | 'maxLength'
> {
  value: string;
  onChangeText: (text: string) => void;
  className?: string;
  /** Spoken label, e.g. "6-digit code from the email" */
  accessibilityLabel?: string;
}

/**
 * The 6-digit field for emailed codes (password reset, email confirmation).
 * iOS and Android offer the code from the email or messages above the keyboard.
 */
export function CodeInput({
  value,
  onChangeText,
  className,
  accessibilityLabel = t('codeInput.a11y'),
  maxLength = 6,
  ...props
}: CodeInputProps) {
  return (
    <TextInput
      placeholder={t('codeInput.placeholder')}
      accessibilityLabel={accessibilityLabel}
      value={value}
      onChangeText={onChangeText}
      keyboardType="number-pad"
      maxLength={maxLength}
      autoComplete="one-time-code"
      textContentType="oneTimeCode"
      className={className}
      placeholderTextColor="#64748b"
      {...props}
    />
  );
}
