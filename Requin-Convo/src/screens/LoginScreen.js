import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import { getFriendlyError } from "../api/client";
import { getRememberedLogin, getRememberPref } from "../storage/secureStore";

export default function LoginScreen() {
  const { login } = useAuth();
  const { theme, colors } = useTheme();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [pref, savedLogin] = await Promise.all([
        getRememberPref(),
        getRememberedLogin(),
      ]);
      if (cancelled) return;
      setRememberMe(pref);
      if (pref && savedLogin) {
        setUsername(savedLogin);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async () => {
    if (submitting) return;
    if (!username.trim()) {
      setError("Enter your email or employee ID.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }

    setError("");
    setSubmitting(true);
    try {
      const res = await login({
        username: username.trim(),
        password,
        rememberMe,
      });
      if (!res?.ok) {
        setError(res?.error || "Sign in failed. Please try again.");
      }
    } catch (err) {
      setError(getFriendlyError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.bg }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={[styles.brand, { color: colors.accent }]}>
            REQUIN CHAT
          </Text>
          <Text style={[styles.title, { color: colors.text }]}>
            Welcome back
          </Text>
          <Text style={[styles.subtitle, { color: colors.muted }]}>
            Sign in to your Requin Chat workspace
          </Text>

          {error ? (
            <View
              style={[
                styles.errorBox,
                { borderColor: colors.danger, backgroundColor: colors.panel },
              ]}
            >
              <Text style={[styles.errorText, { color: colors.danger }]}>
                {error}
              </Text>
            </View>
          ) : null}

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.text }]}>
              Email or Employee ID
            </Text>
            <TextInput
              value={username}
              onChangeText={(val) => {
                setUsername(val);
                if (error) setError("");
              }}
              placeholder="name@company.com or EMP123"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              returnKeyType="next"
              editable={!submitting}
              style={[
                styles.input,
                {
                  backgroundColor: colors.panel,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
            />
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.text }]}>
              Password
            </Text>
            <View style={styles.passwordWrap}>
              <TextInput
                value={password}
                onChangeText={(val) => {
                  setPassword(val);
                  if (error) setError("");
                }}
                placeholder="Enter your password"
                placeholderTextColor={colors.muted}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                returnKeyType="done"
                onSubmitEditing={handleSubmit}
                editable={!submitting}
                style={[
                  styles.input,
                  styles.passwordInput,
                  {
                    backgroundColor: colors.panel,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
              <Pressable
                onPress={() => setShowPassword((prev) => !prev)}
                style={styles.eyeButton}
              >
                <Text style={[styles.eyeText, { color: colors.accent }]}>
                  {showPassword ? "Hide" : "Show"}
                </Text>
              </Pressable>
            </View>
          </View>

          <Pressable
            onPress={() => setRememberMe((prev) => !prev)}
            disabled={submitting}
            hitSlop={8}
            style={styles.rememberRow}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: rememberMe }}
          >
            <Ionicons
              name={rememberMe ? "checkbox" : "square-outline"}
              size={22}
              color={rememberMe ? theme.primary : theme.textSecondary}
            />
            <Text style={[styles.rememberLabel, { color: theme.text }]}>
              Remember me
            </Text>
          </Pressable>

          <Pressable
            onPress={handleSubmit}
            disabled={submitting}
            style={({ pressed }) => [
              styles.button,
              {
                backgroundColor: colors.accent,
                opacity: submitting || pressed ? 0.8 : 1,
              },
            ]}
          >
            {submitting ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={[styles.buttonText, { color: colors.white }]}>
                Sign in
              </Text>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 20,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 24,
  },
  brand: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  title: {
    fontSize: 26,
    fontWeight: "700",
  },
  subtitle: {
    fontSize: 14,
    marginTop: 4,
    marginBottom: 20,
  },
  errorBox: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 16,
  },
  errorText: {
    fontSize: 13,
    fontWeight: "500",
  },
  field: {
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 6,
  },
  input: {
    height: 46,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  passwordWrap: {
    position: "relative",
    justifyContent: "center",
  },
  passwordInput: {
    paddingRight: 64,
  },
  eyeButton: {
    position: "absolute",
    right: 14,
    paddingVertical: 6,
  },
  eyeText: {
    fontSize: 13,
    fontWeight: "600",
  },
  rememberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 40,
    marginBottom: 12,
  },
  rememberLabel: {
    fontSize: 14,
    fontWeight: "500",
  },
  button: {
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: "700",
  },
});
