import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';

import AddEntryScreen from '../screens/add-entry-screen';
import ApplicationProfileScreen from '../screens/application-profile-screen';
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
      <Tab.Screen name="HomeTab" component={HomeScreen} options={{ title: 'Timeline' }} />
      <Tab.Screen
        name="StatisticsTab"
        component={StatisticsScreen}
        options={{ title: 'Statistics' }}
      />
      <Tab.Screen name="SettingsTab" component={SettingsScreen} options={{ title: 'Settings' }} />
    </Tab.Navigator>
  );
};

/**
 * Main application navigator component
 * Sets up the stack navigation structure
 */
export function AppNavigator() {
  return (
    <Stack.Navigator
      initialRouteName="Main"
      screenOptions={{
        headerStyle: {
          backgroundColor: '#f8fafc',
        },
        headerShadowVisible: false,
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
          title: 'Add Entry',
          presentation: 'modal',
          animation: 'slide_from_bottom',
        }}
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
