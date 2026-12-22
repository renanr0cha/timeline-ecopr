import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React, { useState } from 'react';

import { t } from '../i18n';
import { useLanguage } from '../i18n/language';
import { emailVerification } from '../lib/email-verification';
import AddEntryScreen from '../screens/add-entry-screen';
import ApplicationProfileScreen from '../screens/application-profile-screen';
import ConfirmEmailScreen from '../screens/confirm-email-screen';
import HomeScreen from '../screens/home-screen';
import SettingsScreen from '../screens/settings-screen';
import StatisticsScreen from '../screens/statistics-screen';
import { RootStackParamList, TabsParamList } from '../types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabsParamList>();

/**
 * Bottom tabs navigator component
 */
const TabsNavigator = () => {
  useLanguage();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarIcon: ({ focused, color, size }) => {
          let iconName: any = 'home';

          if (route.name === 'HomeTab') {
            iconName = focused ? 'home' : 'home-outline';
          } else if (route.name === 'StatisticsTab') {
            iconName = focused ? 'bar-chart' : 'bar-chart-outline';
          } else if (route.name === 'SettingsTab') {
            iconName = focused ? 'settings' : 'settings-outline';
          }

          return <Ionicons name={iconName} size={size} color={color} />;
        },
        tabBarActiveTintColor: '#D10024',
        tabBarInactiveTintColor: '#64748b',
        headerShown: false,
      })}>
      <Tab.Screen name="HomeTab" component={HomeScreen} options={{ title: t('nav.home') }} />
      <Tab.Screen
        name="StatisticsTab"
        component={StatisticsScreen}
        options={{ title: t('nav.statistics') }}
      />
      <Tab.Screen
        name="SettingsTab"
        component={SettingsScreen}
        options={{ title: t('nav.settings') }}
      />
    </Tab.Navigator>
  );
};

/**
 * Main application navigator component
 * Sets up the stack navigation structure
 */
export function AppNavigator() {
  useLanguage();
  // Right after sign-up the app opens on "Confirm your email"; "Do this later"
  // replaces it with the tabs. Read once, when the signed-in app first shows.
  const [initialRoute] = useState<'Main' | 'ConfirmEmail'>(() =>
    emailVerification.get().promptAfterSignup ? 'ConfirmEmail' : 'Main'
  );

  return (
    <Stack.Navigator
      initialRouteName={initialRoute}
      screenOptions={{
        headerStyle: {
          backgroundColor: '#f8fafc',
        },
        headerShadowVisible: false,
        // iOS would label the back button with the previous screen's title, or
        // with its route name ("Main") when it has none: show the arrow only
        headerBackButtonDisplayMode: 'minimal',
        headerTitleStyle: {
          color: '#0f172a',
          fontWeight: '600',
        },
        contentStyle: {
          backgroundColor: '#f8fafc',
        },
      }}>
      <Stack.Screen name="Main" options={{ headerShown: false }}>
        {() => <TabsNavigator />}
      </Stack.Screen>
      <Stack.Screen
        name="AddEntry"
        component={AddEntryScreen}
        options={{
          title: t('nav.addEntry'),
          // Set here, not from the screen: hiding a modal's header after it
          // opens remounts the screen and loses what was typed
          headerShown: false,
          presentation: 'modal',
          animation: 'slide_from_bottom',
        }}
      />
      <Stack.Screen
        name="ConfirmEmail"
        component={ConfirmEmailScreen}
        options={{ title: t('nav.confirmEmail'), animation: 'slide_from_right' }}
      />
      <Stack.Screen
        name="ApplicationProfile"
        component={ApplicationProfileScreen}
        options={{
          headerShown: false,
          presentation: 'modal',
          animation: 'slide_from_bottom',
        }}
      />
      {/* Development only: UI demo screen fed by mock data. Not bundled in release. */}
      {__DEV__ && (
        <Stack.Screen
          name="MockDataDemo"
          getComponent={() => require('../dev/mock-data-demo').default}
          options={{
            title: 'UI Components Demo (dev)',
            animation: 'slide_from_right',
          }}
        />
      )}
    </Stack.Navigator>
  );
}
