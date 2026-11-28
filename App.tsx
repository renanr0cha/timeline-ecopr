import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import './global.css';
import { ErrorBoundary } from './src/components/error-boundary';
import { Session, sessionStore } from './src/lib/api';
import { AppNavigator } from './src/navigation/app-navigator';
import LoginScreen from './src/screens/login-screen';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    // The store notifies on restore, sign-in, sign-out and expired sessions
    const unsubscribe = sessionStore.subscribe(setSession);
    sessionStore.restore().finally(() => setLoading(false));
    return unsubscribe;
  }, []);

  const renderContent = () => {
    if (loading) {
      return (
        <View className="flex-1 items-center justify-center bg-white">
          <ActivityIndicator size="large" color="#D10024" />
        </View>
      );
    }

    return session ? <AppNavigator /> : <LoginScreen />;
  };

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <NavigationContainer>
          {renderContent()}
          <StatusBar style="dark" />
        </NavigationContainer>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
