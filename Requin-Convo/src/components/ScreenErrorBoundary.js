import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

function ErrorFallbackCard({ onRetry, onClose, title, message }) {
  const { theme } = useTheme();

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.card,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View
          style={[
            styles.iconWrap,
            { backgroundColor: `${theme.danger || "#EF4444"}1A` },
          ]}
        >
          <Ionicons
            name="alert-circle-outline"
            size={32}
            color={theme.danger || "#EF4444"}
          />
        </View>
        <Text style={[styles.title, { color: theme.text }]}>
          {title || "Could not open this file"}
        </Text>
        {message ? (
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            {message}
          </Text>
        ) : null}
        <View style={styles.actions}>
          {onRetry ? (
            <Pressable
              onPress={onRetry}
              style={[styles.btn, { backgroundColor: theme.primary }]}
            >
              <Text style={styles.primaryBtnText}>Retry</Text>
            </Pressable>
          ) : null}
          {onClose ? (
            <Pressable
              onPress={onClose}
              style={[
                styles.btn,
                styles.secondaryBtn,
                { borderColor: theme.border, backgroundColor: theme.surfaceAlt },
              ]}
            >
              <Text style={[styles.secondaryBtnText, { color: theme.text }]}>
                Close
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export default class ScreenErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    if (typeof __DEV__ !== "undefined" && __DEV__) {
      console.warn("[viewer] boundary caught:", error?.message || "render error");
    }
    this.props.onError?.(error);
  }

  handleRetry = () => {
    this.setState({ error: null });
    this.props.onRetry?.();
  };

  render() {
    if (this.state.error) {
      return (
        <ErrorFallbackCard
          title={this.props.title || "Could not open this file"}
          message={this.props.message}
          onRetry={this.handleRetry}
          onClose={this.props.onClose}
        />
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 340,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 22,
    alignItems: "center",
    gap: 10,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
    textAlign: "center",
  },
  subtitle: {
    fontSize: 13.5,
    textAlign: "center",
    lineHeight: 19,
  },
  actions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
  },
  btn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    minWidth: 96,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtn: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: "600",
  },
});
