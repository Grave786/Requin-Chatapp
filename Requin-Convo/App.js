import React, { useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import {
  createNavigationContainerRef,
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from "@react-navigation/native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ThemeProvider, useTheme } from "./src/theme/theme";
import { AlertProvider } from "./src/components/AppAlert";
import { AuthProvider } from "./src/auth/AuthContext";
import { CallProvider, useCall } from "./src/calls/CallContext";
import { useGroupCall } from "./src/calls/GroupCallContext";
import CallBanner from "./src/components/CallBanner";
import InAppBanner from "./src/components/InAppBanner";
import NotificationBootstrap from "./src/notifications/NotificationBootstrap";
import RootNavigator from "./src/navigation/RootNavigator";
import BootErrorScreen from "./src/components/BootErrorScreen";

let GestureHandlerRootView = null;
try {
  GestureHandlerRootView =
    require("react-native-gesture-handler")?.GestureHandlerRootView || null;
} catch {
  GestureHandlerRootView = null;
}

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, hasRendered: false };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidMount() {
    this.setState({ hasRendered: true });
  }

  handleRetry = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      if (typeof __DEV__ !== "undefined" && __DEV__) {
        throw this.state.error;
      }
      if (!this.state.hasRendered) {
        return <BootErrorScreen error={this.state.error} />;
      }
      return (
        <View
          style={{
            flex: 1,
            backgroundColor: "#0B141A",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
            gap: 12,
          }}
        >
          <Text style={{ color: "#F87171", fontSize: 19, fontWeight: "700" }}>
            Something went wrong
          </Text>
          <Text style={{ color: "#E9EDEF", fontSize: 14, textAlign: "center" }}>
            {String(this.state.error?.message || "An unexpected error occurred.").slice(0, 240)}
          </Text>
          <Pressable
            onPress={this.handleRetry}
            style={{
              marginTop: 8,
              backgroundColor: "#00A884",
              paddingHorizontal: 20,
              paddingVertical: 11,
              borderRadius: 10,
            }}
          >
            <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "600" }}>
              Try again
            </Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

export const navigationRef = createNavigationContainerRef();

function AppShell() {
  const { theme } = useTheme();
  const { callState, callBannerVisible, returnToCall } = useCall();
  const { groupCall, groupBannerVisible, returnToGroupCall } = useGroupCall();

  const navTheme = useMemo(() => {
    const base = theme.mode === "dark" ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: theme.mode === "dark",
      colors: {
        ...base.colors,
        primary: theme.primary,
        background: theme.background,
        card: theme.surface,
        text: theme.text,
        border: theme.border,
        notification: theme.accent,
      },
    };
  }, [theme]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <NotificationBootstrap navigationRef={navigationRef} />
      <InAppBanner
        navigationRef={navigationRef}
        callActive={callState.state !== "idle" || groupCall.status !== "idle"}
      />
      <CallBanner
        visible={callBannerVisible || groupBannerVisible}
        callType={groupBannerVisible ? groupCall.type : callState.type}
        peerName={callState.peerUser?.name || "Call"}
        state={groupBannerVisible ? groupCall.status : callState.state}
        durationSec={
          groupBannerVisible ? groupCall.durationSec : callState.durationSec
        }
        isGroup={groupBannerVisible}
        participantCount={groupCall.participants?.size || 0}
        onPress={groupBannerVisible ? returnToGroupCall : returnToCall}
      />
      <NavigationContainer ref={navigationRef} theme={navTheme}>
        <StatusBar
          style={theme.statusBarStyle}
          translucent
          backgroundColor={theme.header}
        />
        <RootNavigator />
      </NavigationContainer>
    </View>
  );
}

export default function App() {
  const tree = (
    <AppErrorBoundary>
      <SafeAreaProvider>
        <ThemeProvider>
          <AlertProvider>
            <AuthProvider>
              <CallProvider navigationRef={navigationRef}>
                <AppShell />
              </CallProvider>
            </AuthProvider>
          </AlertProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </AppErrorBoundary>
  );

  if (GestureHandlerRootView) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        {tree}
      </GestureHandlerRootView>
    );
  }
  return tree;
}
