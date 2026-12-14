import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';

import { sessionStore } from '../lib/api';
import { mockMode, useMockMode } from './dev-tools';

interface DevMockToggleProps {
  /** Opens the UI components demo screen (dev builds only). */
  onOpenDemo?: () => void;
}

/**
 * Development-only control for switching mock (test) data on and off.
 * Loaded through the `DevMockToggle` wrapper in dev-tools, never directly.
 */
export function DevMockToggleImpl({ onOpenDemo }: DevMockToggleProps) {
  const mockEnabled = useMockMode();

  return (
    <View className="mb-3 flex-row items-center rounded-lg border border-dashed border-amber-500 bg-amber-50 px-3 py-2">
      <Text className="flex-1 text-xs font-semibold text-amber-800">
        DEV · {mockEnabled ? 'Showing mock test data (read-only)' : 'Showing real data'}
      </Text>
      {onOpenDemo && (
        <TouchableOpacity
          onPress={onOpenDemo}
          accessibilityRole="button"
          accessibilityLabel="Open UI components demo"
          hitSlop={8}
          className="mr-2 rounded-full bg-amber-100 px-3 py-1.5">
          <Text className="text-xs font-medium text-amber-900">UI demo</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity
        onPress={() => mockMode.toggle()}
        accessibilityRole="switch"
        accessibilityState={{ checked: mockEnabled }}
        accessibilityLabel="Use mock test data"
        hitSlop={8}
        className={`rounded-full px-3 py-1.5 ${mockEnabled ? 'bg-amber-600' : 'bg-amber-100'}`}>
        <Text className={`text-xs font-medium ${mockEnabled ? 'text-white' : 'text-amber-900'}`}>
          {mockEnabled ? 'Mock on' : 'Mock off'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

/**
 * Development-only: sign in as a pretend user with mock data switched on.
 * The session is kept in memory only, so restarting the app signs out.
 */
export function DevMockSignInImpl() {
  return (
    <TouchableOpacity
      onPress={() => {
        mockMode.set(true);
        sessionStore.setTransient({
          token: 'dev-mock-session',
          // Treated as confirmed: no email confirmation prompts in mock mode
          user: { id: 'mock-user-id', email: 'mock.user@example.test', email_verified: true },
        });
      }}
      accessibilityRole="button"
      className="mt-6 min-h-[44px] items-center justify-center rounded-lg border border-dashed border-amber-500 bg-amber-50 px-3">
      <Text className="text-sm font-semibold text-amber-800">DEV · Explore with mock data</Text>
    </TouchableOpacity>
  );
}
