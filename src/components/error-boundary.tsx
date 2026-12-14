import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';

import { t } from '../i18n';
import { reportRenderError } from '../lib/crash-reporting';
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

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    logger.error('Unhandled render error', { error });
    // Errors caught here never reach the global handler, so report them directly
    reportRenderError(error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <View className="flex-1 items-center justify-center bg-white p-6">
        <Text className="mb-2 text-lg font-bold text-gray-900">{t('errorBoundary.title')}</Text>
        <Text className="mb-6 text-center text-sm text-gray-600">{t('errorBoundary.body')}</Text>
        <TouchableOpacity
          onPress={() => this.setState({ hasError: false })}
          accessibilityRole="button"
          className="rounded-full bg-maple-red px-6 py-3">
          <Text className="font-medium text-white">{t('common.tryAgain')}</Text>
        </TouchableOpacity>
      </View>
    );
  }
}
