import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { useUnreadTotal } from "../state/unreadStore";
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
  const totalUnread = useUnreadTotal();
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
          const showBadge = route.name === "Chats" && totalUnread > 0;
          return (
            <View style={styles.iconWrap}>
              <Ionicons
                name={focused ? icons.active : icons.inactive}
                size={size || 22}
                color={color}
              />
              {showBadge ? (
                <View
                  style={[styles.badge, { backgroundColor: theme.primary }]}
                >
                  <Text style={styles.badgeText}>
                    {totalUnread > 99 ? "99+" : totalUnread}
                  </Text>
                </View>
              ) : null}
            </View>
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

const styles = StyleSheet.create({
  iconWrap: {
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: -4,
    right: -12,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
  },
});
