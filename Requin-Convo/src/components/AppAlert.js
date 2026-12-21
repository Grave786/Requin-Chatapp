import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

const AlertContext = createContext({
  showAlert: () => {},
  confirm: async () => false,
});

let externalShowAlert = null;

export function registerGlobalAlert(fn) {
  externalShowAlert = typeof fn === "function" ? fn : null;
}

export function triggerGlobalAlert(opts) {
  if (externalShowAlert) {
    externalShowAlert(opts);
  }
}

const TYPE_META = {
  info: { icon: "information-circle", colorKey: "primary" },
  success: { icon: "checkmark-circle", colorKey: "success" },
  warning: { icon: "warning", colorKey: "warning" },
  danger: { icon: "alert-circle", colorKey: "danger" },
};

export function AlertProvider({ children }) {
  const { theme } = useTheme();
  const [queue, setQueue] = useState([]);
  const scaleAnim = useRef(new Animated.Value(0.92)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  const current = queue[0] || null;

  useEffect(() => {
    if (!current) return;
    scaleAnim.setValue(0.92);
    opacityAnim.setValue(0);
    Animated.parallel([
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 160,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 7,
        tension: 90,
        useNativeDriver: true,
      }),
    ]).start();
  }, [current, opacityAnim, scaleAnim]);

  const dismissCurrent = useCallback(() => {
    setQueue((prev) => prev.slice(1));
  }, []);

  const showAlert = useCallback((opts = {}) => {
    const item = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: opts.title || "",
      message: opts.message || "",
      type: TYPE_META[opts.type] ? opts.type : "info",
      icon: opts.icon || null,
      buttons:
        Array.isArray(opts.buttons) && opts.buttons.length > 0
          ? opts.buttons
          : [{ text: "OK", style: "default" }],
      cancelable: opts.cancelable !== false,
      onCancel: opts.onCancel || null,
    };
    setQueue((prev) => [...prev, item]);
  }, []);

  const confirm = useCallback(
    ({
      title = "Confirm",
      message = "",
      confirmText = "Confirm",
      cancelText = "Cancel",
      destructive = false,
      type,
    } = {}) => {
      return new Promise((resolve) => {
        let settled = false;
        const finish = (val) => {
          if (settled) return;
          settled = true;
          resolve(val);
        };
        showAlert({
          title,
          message,
          type: type || (destructive ? "danger" : "warning"),
          cancelable: true,
          onCancel: () => finish(false),
          buttons: [
            {
              text: cancelText,
              style: "cancel",
              onPress: () => finish(false),
            },
            {
              text: confirmText,
              style: destructive ? "destructive" : "default",
              onPress: () => finish(true),
            },
          ],
        });
      });
    },
    [showAlert]
  );

  useEffect(() => {
    registerGlobalAlert(showAlert);
    return () => registerGlobalAlert(null);
  }, [showAlert]);

  const meta = current ? TYPE_META[current.type] || TYPE_META.info : TYPE_META.info;
  const badgeColor = theme[meta.colorKey] || theme.primary;
  const iconName = current?.icon || meta.icon;
  const isStacked = (current?.buttons?.length || 0) >= 3;

  const handleBackdropOrBack = () => {
    if (!current || !current.cancelable) return;
    current.onCancel?.();
    dismissCurrent();
  };

  return (
    <AlertContext.Provider value={{ showAlert, confirm }}>
      {children}
      <Modal
        visible={Boolean(current)}
        transparent
        animationType="none"
        onRequestClose={handleBackdropOrBack}
      >
        <Pressable
          style={[styles.backdrop, { backgroundColor: theme.overlay }]}
          onPress={handleBackdropOrBack}
        >
          <Animated.View
            style={[
              styles.card,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                opacity: opacityAnim,
                transform: [{ scale: scaleAnim }],
              },
            ]}
          >
            <Pressable onPress={() => {}} style={styles.inner}>
              <View
                style={[
                  styles.iconBadge,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Ionicons name={iconName} size={26} color={badgeColor} />
              </View>

              {current?.title ? (
                <Text style={[styles.title, { color: theme.text }]}>
                  {current.title}
                </Text>
              ) : null}

              {current?.message ? (
                <Text style={[styles.message, { color: theme.textSecondary }]}>
                  {current.message}
                </Text>
              ) : null}

              <View
                style={[
                  styles.actions,
                  isStacked ? styles.actionsStacked : styles.actionsRow,
                ]}
              >
                {(current?.buttons || []).map((btn, idx) => {
                  const isCancel = btn.style === "cancel";
                  const isDestructive = btn.style === "destructive";
                  const bg = isCancel
                    ? theme.surfaceAlt
                    : isDestructive
                    ? theme.danger
                    : theme.primary;
                  const txtColor = isCancel ? theme.text : "#FFFFFF";

                  return (
                    <Pressable
                      key={`${btn.text}-${idx}`}
                      onPress={() => {
                        dismissCurrent();
                        btn.onPress?.();
                      }}
                      style={({ pressed }) => [
                        styles.btn,
                        !isStacked && styles.btnFlex,
                        {
                          backgroundColor: bg,
                          borderColor: isCancel ? theme.border : bg,
                          opacity: pressed ? 0.85 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.btnText, { color: txtColor }]}>
                        {btn.text}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Pressable>
          </Animated.View>
        </Pressable>
      </Modal>
    </AlertContext.Provider>
  );
}

export function useAlert() {
  return useContext(AlertContext);
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 340,
    borderRadius: 20,
    borderWidth: 1,
    overflow: "hidden",
  },
  inner: {
    padding: 22,
    alignItems: "center",
  },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 6,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginBottom: 20,
  },
  actions: {
    width: "100%",
    gap: 10,
  },
  actionsRow: {
    flexDirection: "row",
  },
  actionsStacked: {
    flexDirection: "column",
  },
  btn: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  btnFlex: {
    flex: 1,
  },
  btnText: {
    fontSize: 14,
    fontWeight: "700",
  },
});
