import React, { useRef, useState } from 'react';
import { Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { Disclaimer } from '../components/disclaimer';
import { ScreenContent } from '../components/screen-content';
import { DevMockSignIn } from '../dev/dev-tools';
import { ApiError } from '../lib/api';
import {
  confirmPasswordReset,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  requestPasswordReset,
  signInWithEmail,
  signUpWithEmail,
} from '../lib/auth';
import { isApiConfigured } from '../lib/env';

type Mode = 'signin' | 'signup' | 'reset' | 'reset-confirm';

const SUBTITLES: Record<Mode, string> = {
  signin: 'Track your permanent residence application',
  signup: 'Create an account to save your timeline',
  reset: 'Enter your email and we will send you a reset code',
  'reset-confirm': 'Enter the 6-digit code from the email and a new password',
};

const BUTTON_LABELS: Record<Mode, string> = {
  signin: 'Sign In',
  signup: 'Create account',
  reset: 'Send reset code',
  'reset-confirm': 'Set new password',
};

const INPUT_CLASS = 'mb-4 w-full rounded-[10px] border border-gray-200 bg-white p-[15px] text-base';

/** Friendlier wording for the errors users can act on */
const describeError = (error: unknown): string => {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'invalid_credentials':
        return 'Incorrect email or password.';
      case 'email_taken':
        return 'An account with this email already exists. Try signing in.';
      case 'invalid_email':
        return 'Please enter a valid email address.';
      case 'weak_password':
        return `Password must be ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters.`;
      case 'invalid_code':
        return 'That code is incorrect or has expired. Request a new one.';
      case 'rate_limited':
        return 'Too many attempts. Please try again later.';
    }
    return error.message;
  }
  return 'Something went wrong. Please try again.';
};

const Link = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <TouchableOpacity onPress={onPress} accessibilityRole="button" hitSlop={12} className="py-2">
    <Text className="text-[15px] font-medium text-maple-red">{label}</Text>
  </TouchableOpacity>
);

/**
 * Sign in, sign up and password reset. On success the session store
 * updates and App.tsx switches to the main app.
 */
export default function LoginScreen() {
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const submittingRef = useRef(false);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setPassword('');
    setCode('');
  };

  const handleSubmit = async () => {
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      setError('Please enter your email');
      return;
    }
    if (mode !== 'reset' && !password) {
      setError('Please enter your password');
      return;
    }
    if ((mode === 'signup' || mode === 'reset-confirm') && password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
      return;
    }
    if (mode === 'reset-confirm' && !/^\d{6}$/.test(code.trim())) {
      setError('Enter the 6-digit code from the email');
      return;
    }

    if ((mode === 'signup' || mode === 'reset-confirm') && password.length > MAX_PASSWORD_LENGTH) {
      setError(`Password must be at most ${MAX_PASSWORD_LENGTH} characters`);
      return;
    }

    // Ignore a second tap while the first request is in flight
    if (submittingRef.current) return;
    submittingRef.current = true;

    try {
      setIsLoading(true);
      setError(null);

      if (mode === 'signin') {
        await signInWithEmail(trimmedEmail, password);
      } else if (mode === 'signup') {
        await signUpWithEmail(trimmedEmail, password);
      } else if (mode === 'reset') {
        await requestPasswordReset(trimmedEmail);
        switchMode('reset-confirm');
        Alert.alert(
          'Check your email',
          'If an account exists for that address, we sent it a 6-digit code. It is valid for 15 minutes.'
        );
      } else {
        await confirmPasswordReset(trimmedEmail, code.trim(), password);
      }
    } catch (err) {
      setError(describeError(err));
    } finally {
      submittingRef.current = false;
      setIsLoading(false);
    }
  };

  return (
    <ScreenContent scrollable>
      <View className="items-center px-2 py-12">
        <View
          className="mb-6 h-[88px] w-[88px] items-center justify-center rounded-full bg-maple-red"
          accessible={false}>
          <Text className="text-[32px] font-bold text-white">PR</Text>
        </View>

        <Text className="mb-2 text-[28px] font-bold text-text-primary" accessibilityRole="header">
          PR Timeline
        </Text>
        <Text className="mb-8 text-center text-base text-text-secondary">{SUBTITLES[mode]}</Text>

        <View className="w-full max-w-[350px]">
          {!isApiConfigured && (
            <View className="mb-4 rounded-lg bg-amber-50 p-3">
              <Text className="text-sm text-amber-800">
                {__DEV__
                  ? 'DEV: EXPO_PUBLIC_API_URL is not set, so sign-in is unavailable. Use mock data below, or set it in .env and restart.'
                  : 'This version of the app is not configured correctly. Please update to the latest version.'}
              </Text>
            </View>
          )}

          <TextInput
            placeholder="Email"
            accessibilityLabel="Email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            // The account's username for iOS Password AutoFill. With
            // "emailAddress", iOS takes the nearest field above the new
            // password (the 6-digit code) as the username and suggests one there
            textContentType="username"
            editable={mode !== 'reset-confirm'}
            className={INPUT_CLASS}
            placeholderTextColor="#64748b"
          />

          {mode === 'reset-confirm' && (
            <TextInput
              placeholder="6-digit code"
              accessibilityLabel="6-digit code from the email"
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              maxLength={6}
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              className={INPUT_CLASS}
              placeholderTextColor="#64748b"
            />
          )}

          {mode !== 'reset' && (
            <TextInput
              // Remount per mode: iOS decides between "saved password" and
              // "suggest a strong password" when the field is created, and
              // keeps offering a strong password on sign-in otherwise
              key={mode}
              placeholder={mode === 'reset-confirm' ? 'New password' : 'Password'}
              accessibilityLabel={mode === 'reset-confirm' ? 'New password' : 'Password'}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              textContentType={mode === 'signin' ? 'password' : 'newPassword'}
              className={INPUT_CLASS}
              placeholderTextColor="#64748b"
            />
          )}

          {error && (
            <View className="mb-4 rounded-lg border-l-4 border-l-status-error bg-[rgba(185,28,28,0.08)] p-3">
              <Text className="text-sm text-status-error" accessibilityLiveRegion="polite">
                {error}
              </Text>
            </View>
          )}

          <TouchableOpacity
            onPress={handleSubmit}
            disabled={isLoading || !isApiConfigured}
            accessibilityRole="button"
            accessibilityState={{ disabled: isLoading || !isApiConfigured, busy: isLoading }}
            className={`mb-4 min-h-[52px] w-full items-center justify-center rounded-[10px] bg-maple-red ${
              !isApiConfigured ? 'opacity-50' : ''
            }`}>
            <Text className="text-base font-semibold text-white">
              {isLoading ? 'Please wait…' : BUTTON_LABELS[mode]}
            </Text>
          </TouchableOpacity>

          <View className="flex-row flex-wrap items-center justify-center">
            {mode === 'signin' ? (
              <>
                <Link label="Create an account" onPress={() => switchMode('signup')} />
                <Text className="mx-3 text-text-secondary">•</Text>
                <Link label="Forgot password?" onPress={() => switchMode('reset')} />
              </>
            ) : (
              <>
                {mode === 'reset-confirm' && (
                  <>
                    <Link label="Send a new code" onPress={() => switchMode('reset')} />
                    <Text className="mx-3 text-text-secondary">•</Text>
                  </>
                )}
                <Link label="Back to sign in" onPress={() => switchMode('signin')} />
              </>
            )}
          </View>

          <DevMockSignIn />
        </View>

        <Disclaimer className="mt-10 w-full max-w-[350px]" />
      </View>
    </ScreenContent>
  );
}
