import React, { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { Edge, SafeAreaView } from 'react-native-safe-area-context';

interface ScreenContentProps {
  children: ReactNode;
  scrollable?: boolean;
  padded?: boolean;
  gradient?: boolean;
  noSafeArea?: boolean;
  /**
   * Safe-area edges to pad (default: all). A navigation header already clears
   * the status bar, and the tab bar the home indicator: padding those edges
   * again leaves an empty strip.
   */
  edges?: Edge[];
}

/** For screens under a navigation header */
export const BELOW_HEADER_EDGES: Edge[] = ['right', 'bottom', 'left'];
/** For screens above the bottom tab bar */
export const ABOVE_TAB_BAR_EDGES: Edge[] = ['top', 'right', 'left'];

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
  edges,
}) => {
  // Typed loosely: View ignores `edges`
  const Container: React.ElementType = noSafeArea ? View : SafeAreaView;
  const paddingClass = padded ? 'px-4' : '';

  return (
    <View style={{ flex: 1, backgroundColor: gradient ? '#f8f9fa' : '#ffffff' }}>
      <Container style={{ flex: 1 }} edges={edges}>
        {/* Android too: edge-to-edge windows no longer resize for the keyboard */}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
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
