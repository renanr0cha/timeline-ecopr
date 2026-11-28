import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';

import { logger } from '../lib/logger';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Catches render errors anywhere below it so one broken screen
 * does not take down the whole app.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    logger.error('Unhandled render error', { error });
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <View className="flex-1 items-center justify-center bg-white p-6">
        <Text className="mb-2 text-lg font-bold text-gray-900">Something went wrong</Text>
        <Text className="mb-6 text-center text-sm text-gray-600">
          The app ran into an unexpected problem. Your saved timeline is not affected.
        </Text>
        <TouchableOpacity
          onPress={() => this.setState({ hasError: false })}
          accessibilityRole="button"
          className="rounded-full bg-maple-red px-6 py-3">
          <Text className="font-medium text-white">Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }
}
