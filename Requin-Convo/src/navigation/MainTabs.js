import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { useUnreadTotal } from "../state/unreadStore";
import ChatsScreen from "../screens/ChatsScreen";
import FilesScreen from "../screens/FilesScreen";
import ProfileStack from "./ProfileStack";

const TABS = [
  { name: "Chats", active: "chatbubbles", inactive: "chatbubbles-outline" },
  { name: "Files", active: "folder", inactive: "folder-outline" },
  { name: "Profile", active: "person", inactive: "person-outline" },
];

export default function MainTabs({ navigation, route }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const totalUnread = useUnreadTotal();
  const bottomPad = Math.max(insets.bottom, 8);

  const [activeIndex, setActiveIndex] = useState(0);
  const scrollRef = useRef(null);

  const goToTab = useCallback(
    (idx, animated = true) => {
      const clamped = Math.max(0, Math.min(TABS.length - 1, idx));
      setActiveIndex(clamped);
      scrollRef.current?.scrollTo({ x: clamped * width, animated });
    },
    [width]
  );

  useEffect(() => {
    const requested = route?.params?.screen;
    if (!requested) return;
    const idx = TABS.findIndex((t) => t.name === requested);
    if (idx >= 0) {
      goToTab(idx, false);
    }
  }, [route?.params?.screen, goToTab]);

  const handleScroll = useCallback(
    (e) => {
      if (!width) return;
      const x = e.nativeEvent.contentOffset.x || 0;
      const idx = Math.round(x / width);
      if (idx >= 0 && idx < TABS.length && idx !== activeIndex) {
        setActiveIndex(idx);
      }
    },
    [width, activeIndex]
  );

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        bounces={false}
        directionalLockEnabled
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onMomentumScrollEnd={handleScroll}
        style={styles.pager}
      >
        <View style={[styles.page, { width }]}>
          <ChatsScreen navigation={navigation} />
        </View>
        <View style={[styles.page, { width }]}>
          <FilesScreen navigation={navigation} />
        </View>
        <View style={[styles.page, { width }]}>
          <ProfileStack navigation={navigation} />
        </View>
      </ScrollView>

      <View
        style={[
          styles.tabBar,
          {
            backgroundColor: theme.tabBar,
            borderTopColor: theme.border,
            paddingBottom: bottomPad,
            height: 54 + bottomPad,
          },
        ]}
      >
        {TABS.map((tab, idx) => {
          const focused = idx === activeIndex;
          const color = focused ? theme.tabActive : theme.tabInactive;
          const showBadge = tab.name === "Chats" && totalUnread > 0;
          return (
            <Pressable
              key={tab.name}
              onPress={() => goToTab(idx, true)}
              style={styles.tabItem}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
            >
              <View style={styles.iconWrap}>
                <Ionicons
                  name={focused ? tab.active : tab.inactive}
                  size={22}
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
              <Text style={[styles.tabLabel, { color }]}>{tab.name}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  pager: {
    flex: 1,
  },
  page: {
    flex: 1,
  },
  tabBar: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 6,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: "700",
  },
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
