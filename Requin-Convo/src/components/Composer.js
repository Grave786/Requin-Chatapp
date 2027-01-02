import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  AppState,
  Keyboard,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { ComposerReplyBar } from "./ReplyPreview";
import PasteImageChip from "./PasteImageChip";
import VoiceRecorder from "./VoiceRecorder";
import { getClipboardImage, preparePastedImageUris } from "../utils/clipboardImage";

const CLIPBOARD_CHECK_THROTTLE_MS = 1500;

let PasteInputWrapper = null;
try {
  const mod = require("expo-paste-input");
  PasteInputWrapper = mod?.TextInputWrapper || mod?.TextInputWrapperView || null;
} catch {
  PasteInputWrapper = null;
}

function cleanMessageText(val) {
  return String(val || "").replace(
    /^[\s\u200B\u200C\u200D\uFEFF]+|[\s\u200B\u200C\u200D\uFEFF]+$/g,
    ""
  );
}

function hasVisibleText(val) {
  return (
    String(val || "").replace(/[\s\u200B\u200C\u200D\uFEFF]/g, "").length > 0
  );
}

export default function Composer({
  placeholder = "Message",
  onSend,
  onSendVoice,
  onTypingStart,
  onTypingStop,
  onPressAttach,
  onPressCamera,
  onPasteImage,
  replyingTo = null,
  onCancelReply,
  disabled = false,
  focusTrigger = 0,
}) {
  const { theme } = useTheme();
  const [text, setText] = useState("");
  const [recording, setRecording] = useState(false);
  const [clipboardItem, setClipboardItem] = useState(null);
  const inputRef = useRef(null);
  const typingActiveRef = useRef(false);
  const lastTypingEmitRef = useRef(0);
  const stopTimerRef = useRef(null);
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const prevEnabledRef = useRef(false);
  const lastClipboardCheckRef = useRef(0);
  const checkingClipboardRef = useRef(false);
  const dismissedFingerprintRef = useRef("");
  const sentFingerprintRef = useRef("");

  useEffect(() => {
    if (replyingTo) {
      setTimeout(() => inputRef.current?.focus?.(), 40);
    }
  }, [replyingTo]);

  useEffect(() => {
    if (focusTrigger > 0) {
      setTimeout(() => inputRef.current?.focus?.(), 60);
    }
  }, [focusTrigger]);

  const hasText = hasVisibleText(text);
  const canSend = hasText && !disabled;

  useEffect(() => {
    if (canSend && !prevEnabledRef.current) {
      scaleAnim.setValue(0.88);
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 6,
        tension: 120,
        useNativeDriver: true,
      }).start();
    }
    prevEnabledRef.current = canSend;
  }, [canSend, scaleAnim]);

  const stopTypingNow = () => {
    if (stopTimerRef.current) {
      clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    if (typingActiveRef.current) {
      typingActiveRef.current = false;
      onTypingStop?.();
    }
  };

  useEffect(() => {
    return () => {
      stopTypingNow();
    };
  }, []);

  const checkClipboard = useCallback(async () => {
    if (disabled || !onPasteImage) return;
    if (AppState.currentState !== "active") return;
    const now = Date.now();
    if (now - lastClipboardCheckRef.current < CLIPBOARD_CHECK_THROTTLE_MS) {
      return;
    }
    if (checkingClipboardRef.current) return;
    lastClipboardCheckRef.current = now;
    checkingClipboardRef.current = true;
    try {
      const item = await getClipboardImage();
      if (!item || !item.fingerprint) {
        setClipboardItem(null);
        return;
      }
      if (
        item.fingerprint === dismissedFingerprintRef.current ||
        item.fingerprint === sentFingerprintRef.current
      ) {
        setClipboardItem(null);
        return;
      }
      setClipboardItem(item);
    } finally {
      checkingClipboardRef.current = false;
    }
  }, [disabled, onPasteImage]);

  useEffect(() => {
    const appSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        checkClipboard();
      }
    });
    const kbSub = Keyboard.addListener("keyboardDidShow", () => {
      checkClipboard();
    });
    return () => {
      appSub?.remove?.();
      kbSub?.remove?.();
    };
  }, [checkClipboard]);

  const handlePressPasteChip = useCallback(
    (item) => {
      if (!item) return;
      sentFingerprintRef.current = item.fingerprint || "";
      setClipboardItem(null);
      const caption = cleanMessageText(text);
      if (hasVisibleText(caption)) {
        stopTypingNow();
        setText("");
      }
      onPasteImage?.(item, caption);
    },
    [text, onPasteImage]
  );

  const handleDismissPasteChip = useCallback((fingerprint) => {
    dismissedFingerprintRef.current = fingerprint || "";
    setClipboardItem(null);
  }, []);

  const handleNativePaste = useCallback(
    async (payload) => {
      if (!payload || payload.type !== "images" || !Array.isArray(payload.uris)) {
        return;
      }
      const items = await preparePastedImageUris(payload.uris);
      if (!items.length) return;
      setClipboardItem(null);
      const caption = cleanMessageText(text);
      if (hasVisibleText(caption)) {
        stopTypingNow();
        setText("");
      }
      onPasteImage?.(items, caption);
    },
    [text, onPasteImage]
  );

  const handleChangeText = (val) => {
    setText(val);
    if (hasVisibleText(val)) {
      const now = Date.now();
      if (!typingActiveRef.current || now - lastTypingEmitRef.current >= 2500) {
        typingActiveRef.current = true;
        lastTypingEmitRef.current = now;
        onTypingStart?.();
      }
      if (stopTimerRef.current) clearTimeout(stopTimerRef.current);
      stopTimerRef.current = setTimeout(stopTypingNow, 3000);
    } else {
      stopTypingNow();
    }
  };

  const handleSend = () => {
    const cleaned = cleanMessageText(text);
    if (!hasVisibleText(cleaned) || disabled) return;
    stopTypingNow();
    setText("");
    onSend?.(cleaned);
  };

  return (
    <View style={{ backgroundColor: theme.chatBg }}>
      <ComposerReplyBar replyingTo={replyingTo} onCancel={onCancelReply} />
      {!recording ? (
        <PasteImageChip
          item={clipboardItem}
          onPress={handlePressPasteChip}
          onDismiss={handleDismissPasteChip}
        />
      ) : null}
      {recording ? (
        <VoiceRecorder
          onCancel={() => setRecording(false)}
          onSend={(voice) => {
            setRecording(false);
            onSendVoice?.(voice);
          }}
        />
      ) : (
        <View style={styles.bar}>
          <Pressable
            onPress={() => {
              if (!disabled) inputRef.current?.focus?.();
            }}
            style={[
              styles.inputPill,
              {
                backgroundColor: theme.composerInput,
                borderColor: theme.border,
              },
            ]}
          >
            {(() => {
              const inputEl = (
                <TextInput
                  ref={inputRef}
                  value={text}
                  onChangeText={handleChangeText}
                  onFocus={checkClipboard}
                  onBlur={stopTypingNow}
                  placeholder={placeholder}
                  placeholderTextColor={theme.textSecondary}
                  multiline
                  blurOnSubmit={false}
                  showSoftInputOnFocus={true}
                  editable={!disabled}
                  style={[styles.input, { color: theme.text }]}
                />
              );
              if (PasteInputWrapper) {
                return (
                  <PasteInputWrapper
                    style={{ flex: 1 }}
                    disabled={disabled}
                    onPaste={handleNativePaste}
                  >
                    {inputEl}
                  </PasteInputWrapper>
                );
              }
              return inputEl;
            })()}
            {!disabled ? (
              <View style={styles.attachIcons}>
                {onPressAttach ? (
                  <Pressable
                    onPress={onPressAttach}
                    hitSlop={6}
                    style={styles.pillIconBtn}
                    accessibilityLabel="Attach file"
                  >
                    <Ionicons
                      name="attach-outline"
                      size={22}
                      color={theme.textSecondary}
                    />
                  </Pressable>
                ) : null}
                {onPressCamera ? (
                  <Pressable
                    onPress={onPressCamera}
                    hitSlop={6}
                    style={styles.pillIconBtn}
                    accessibilityLabel="Open camera"
                  >
                    <Ionicons
                      name="camera-outline"
                      size={21}
                      color={theme.textSecondary}
                    />
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </Pressable>
          <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
            <Pressable
              onPress={() => {
                if (hasText) {
                  handleSend();
                } else if (!disabled && onSendVoice) {
                  stopTypingNow();
                  setRecording(true);
                }
              }}
              disabled={disabled || (!hasText && !onSendVoice)}
              accessibilityLabel={hasText ? "Send message" : "Record voice message"}
              style={[
                styles.sendBtn,
                {
                  backgroundColor:
                    hasText || onSendVoice ? theme.primary : theme.surfaceAlt,
                  opacity: disabled ? 0.5 : 1,
                },
              ]}
            >
              <Ionicons
                name={hasText ? "send" : "mic-outline"}
                size={hasText ? 19 : 22}
                color={hasText || onSendVoice ? "#FFFFFF" : theme.textSecondary}
                style={hasText ? styles.sendIcon : null}
              />
            </Pressable>
          </Animated.View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  inputPill: {
    flex: 1,
    minHeight: 46,
    maxHeight: 120,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "flex-end",
    paddingLeft: 16,
    paddingRight: 8,
  },
  input: {
    flex: 1,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: 15,
    lineHeight: 20,
  },
  attachIcons: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 5,
  },
  pillIconBtn: {
    width: 34,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  sendIcon: {
    marginLeft: 2,
  },
});
