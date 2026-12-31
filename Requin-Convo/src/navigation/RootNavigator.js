import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import LoginScreen from "../screens/LoginScreen";
import MainTabs from "./MainTabs";
import ChatScreen from "../screens/ChatScreen";
import ChatInfoScreen from "../screens/ChatInfoScreen";
import SavedScreen from "../screens/SavedScreen";
import ThreadsScreen from "../screens/ThreadsScreen";
import ThreadScreen from "../screens/ThreadScreen";
import AdminHomeScreen from "../screens/admin/AdminHomeScreen";
import AdminUsersScreen from "../screens/admin/AdminUsersScreen";
import AdminHistoryScreen from "../screens/admin/AdminHistoryScreen";
import AdminConversationScreen from "../screens/admin/AdminConversationScreen";
import MediaViewerScreen from "../screens/MediaViewerScreen";
import CallScreen from "../screens/CallScreen";
import GroupCallScreen from "../screens/GroupCallScreen";
import ForwardScreen from "../screens/ForwardScreen";
import NewGroupScreen from "../screens/NewGroupScreen";
import NewChannelScreen from "../screens/NewChannelScreen";
import CallInfoScreen from "../screens/CallInfoScreen";
import NewCallScreen from "../screens/NewCallScreen";
import UserProfileScreen from "../screens/UserProfileScreen";
import NotificationSettingsScreen from "../screens/NotificationSettingsScreen";
import DiagnosticsScreen from "../screens/DiagnosticsScreen";

const Stack = createNativeStackNavigator();

function AuthStack() {
  const { theme } = useTheme();
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.background },
      }}
    >
      <Stack.Screen name="Login" component={LoginScreen} />
    </Stack.Navigator>
  );
}

function AppStack({ isSuperAdmin }) {
  const { theme } = useTheme();
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.background },
      }}
    >
      <Stack.Screen name="MainTabs" component={MainTabs} />
      <Stack.Screen
        name="Chat"
        component={ChatScreen}
        options={{
          headerShown: false,
          gestureEnabled: true,
          animation: "slide_from_right",
          animationDuration: 200,
          contentStyle: { backgroundColor: theme.chatBg },
        }}
      />
      <Stack.Screen
        name="ChatInfo"
        component={ChatInfoScreen}
        options={{
          headerShown: false,
          gestureEnabled: true,
          animation: "slide_from_right",
        }}
      />
      <Stack.Screen
        name="Saved"
        component={SavedScreen}
        options={{
          headerShown: false,
          gestureEnabled: true,
          animation: "slide_from_right",
        }}
      />
      <Stack.Screen
        name="Threads"
        component={ThreadsScreen}
        options={{
          headerShown: false,
          gestureEnabled: true,
          animation: "slide_from_right",
        }}
      />
      <Stack.Screen
        name="Thread"
        component={ThreadScreen}
        options={{
          headerShown: false,
          gestureEnabled: true,
          animation: "slide_from_right",
        }}
      />
      <Stack.Screen
        name="MediaViewer"
        component={MediaViewerScreen}
        options={{
          headerShown: false,
          gestureEnabled: true,
          animation: "fade",
        }}
      />
      <Stack.Screen
        name="Call"
        component={CallScreen}
        options={{
          headerShown: false,
          gestureEnabled: false,
          animation: "fade",
        }}
      />
      <Stack.Screen
        name="GroupCall"
        component={GroupCallScreen}
        options={{
          headerShown: false,
          gestureEnabled: false,
          animation: "fade",
        }}
      />
      <Stack.Screen
        name="Forward"
        component={ForwardScreen}
        options={{
          headerShown: false,
          gestureEnabled: true,
          animation: "slide_from_bottom",
        }}
      />
      <Stack.Screen
        name="NewGroup"
        component={NewGroupScreen}
        options={{
          headerShown: false,
          gestureEnabled: true,
          animation: "slide_from_bottom",
        }}
      />
      <Stack.Screen
        name="NewChannel"
        component={NewChannelScreen}
        options={{
          headerShown: false,
          gestureEnabled: true,
          animation: "slide_from_bottom",
        }}
      />
      <Stack.Screen
        name="CallInfo"
        component={CallInfoScreen}
        options={{
          headerShown: false,
          gestureEnabled: true,
          animation: "slide_from_right",
        }}
      />
      <Stack.Screen
        name="NewCall"
        component={NewCallScreen}
        options={{
          headerShown: false,
          gestureEnabled: true,
          animation: "slide_from_bottom",
        }}
      />
      <Stack.Screen
        name="UserProfile"
        component={UserProfileScreen}
        options={{
          headerShown: false,
          gestureEnabled: true,
          animation: "slide_from_right",
        }}
      />
      <Stack.Screen
        name="NotificationSettings"
        component={NotificationSettingsScreen}
        options={{
          headerShown: false,
          gestureEnabled: true,
          animation: "slide_from_right",
        }}
      />
      <Stack.Screen
        name="Diagnostics"
        component={DiagnosticsScreen}
        options={{
          headerShown: false,
          gestureEnabled: true,
          animation: "slide_from_right",
        }}
      />
      {isSuperAdmin ? (
        <>
          <Stack.Screen
            name="AdminHome"
            component={AdminHomeScreen}
            options={{
              headerShown: false,
              gestureEnabled: true,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="AdminUsers"
            component={AdminUsersScreen}
            options={{
              headerShown: false,
              gestureEnabled: true,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="AdminHistory"
            component={AdminHistoryScreen}
            options={{
              headerShown: false,
              gestureEnabled: true,
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="AdminConversation"
            component={AdminConversationScreen}
            options={{
              headerShown: false,
              gestureEnabled: true,
              animation: "slide_from_right",
            }}
          />
        </>
      ) : null}
    </Stack.Navigator>
  );
}

export default function RootNavigator() {
  const { token, loading, isSuperAdmin } = useAuth();
  const { colors } = useTheme();

  if (loading) {
    return (
      <View style={[styles.splash, { backgroundColor: colors.bg }]}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={[styles.splashText, { color: colors.muted }]}>
          Loading Requin Chat...
        </Text>
      </View>
    );
  }

  return token ? <AppStack isSuperAdmin={isSuperAdmin} /> : <AuthStack />;
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  splashText: {
    fontSize: 14,
    fontWeight: "500",
  },
});
