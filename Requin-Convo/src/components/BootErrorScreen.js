import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

export default function BootErrorScreen({ error }) {
  const errName = String(error?.name || "Error");
  const errMsg = String(error?.message || "Unknown startup error").slice(0, 400);
  const errStack = String(error?.stack || "").slice(0, 800);

  return (
    <View style={styles.root}>
      <Text style={styles.title}>Startup error</Text>
      <Text style={styles.message}>{`${errName}: ${errMsg}`}</Text>
      {errStack ? (
        <ScrollView style={styles.stackBox} contentContainerStyle={styles.stackContent}>
          <Text style={styles.stackText}>{errStack}</Text>
        </ScrollView>
      ) : null}
      <Text style={styles.hint}>
        Take a screenshot and send it to the developer
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#0B141A",
    paddingTop: 56,
    paddingBottom: 32,
    paddingHorizontal: 20,
  },
  title: {
    color: "#F87171",
    fontSize: 20,
    fontWeight: "700",
    marginBottom: 10,
  },
  message: {
    color: "#E9EDEF",
    fontSize: 14.5,
    lineHeight: 20,
    marginBottom: 14,
  },
  stackBox: {
    flex: 1,
    backgroundColor: "#111B21",
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
  },
  stackContent: {
    paddingBottom: 12,
  },
  stackText: {
    color: "#94A3B8",
    fontSize: 11.5,
    fontFamily: "monospace",
  },
  hint: {
    color: "#8696A0",
    fontSize: 13,
    textAlign: "center",
  },
});
