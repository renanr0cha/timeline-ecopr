import React, { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

interface ScreenContentProps {
  children: ReactNode;
  scrollable?: boolean;
  padded?: boolean;
  gradient?: boolean;
  noSafeArea?: boolean;
}

/**
 * Wrapper component for screen content with consistent styling.
 * Handles safe areas on both platforms and keeps inputs clear of the keyboard.
 */
export const ScreenContent: React.FC<ScreenContentProps> = ({
  children,
  scrollable = false,
  padded = true,
  gradient = true,
  noSafeArea = false,
}) => {
  const Container = noSafeArea ? View : SafeAreaView;
  const paddingClass = padded ? 'px-4' : '';

  return (
    <View style={{ flex: 1, backgroundColor: gradient ? '#f8f9fa' : '#ffffff' }}>
      <Container style={{ flex: 1 }}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {scrollable ? (
            <ScrollView
              className={`flex-1 ${paddingClass}`}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={padded ? { paddingBottom: 20 } : undefined}>
              {children}
            </ScrollView>
          ) : (
            <View className={`flex-1 ${paddingClass}`}>{children}</View>
          )}
        </KeyboardAvoidingView>
      </Container>
    </View>
  );
};
