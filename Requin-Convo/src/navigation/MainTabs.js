import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import ChatsScreen from "../screens/ChatsScreen";
import FilesScreen from "../screens/FilesScreen";
import ProfileStack from "./ProfileStack";

const Tab = createBottomTabNavigator();

const TAB_ICONS = {
  Chats: { active: "chatbubbles", inactive: "chatbubbles-outline" },
  Files: { active: "folder", inactive: "folder-outline" },
  Profile: { active: "person", inactive: "person-outline" },
};

export default function MainTabs() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        sceneStyle: { backgroundColor: theme.background },
        tabBarStyle: {
          backgroundColor: theme.tabBar,
          borderTopColor: theme.border,
          paddingBottom: bottomPad,
          paddingTop: 6,
          height: 54 + bottomPad,
        },
        tabBarActiveTintColor: theme.tabActive,
        tabBarInactiveTintColor: theme.tabInactive,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "700",
        },
        tabBarIcon: ({ focused, color, size }) => {
          const icons = TAB_ICONS[route.name] || TAB_ICONS.Chats;
          return (
            <Ionicons
              name={focused ? icons.active : icons.inactive}
              size={size || 22}
              color={color}
            />
          );
        },
      })}
    >
      <Tab.Screen name="Chats" component={ChatsScreen} />
      <Tab.Screen name="Files" component={FilesScreen} />
      <Tab.Screen name="Profile" component={ProfileStack} />
    </Tab.Navigator>
  );
}
