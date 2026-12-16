import React, { useState, useEffect, useRef } from "react";
import Picker from "emoji-picker-react";
import { Check } from "lucide-react";
import {
  PRESENCE_OPTIONS,
  CLEAR_OPTIONS,
  QUICK_PRESETS,
  computeClearAt,
  inferClearKey,
  formatClearAt,
  saveStatus,
  clearStatus,
} from "../../utilis/userStatus";

export default function StatusEditor({
  userId,
  initial = null,
  onSaved,
  onCancel,
  onDraftChange,
}) {
  const resolveInitialClearKey = (src) =>
    src?.clearAfter || inferClearKey(src?.clearAt) || "never";

  const [presence, setPresence] = useState(initial?.presence || "online");
  const [emoji, setEmoji] = useState(initial?.emoji || "💬");
  const [text, setText] = useState(initial?.text || "");
  const [clearKey, setClearKey] = useState(() => resolveInitialClearKey(initial));
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const pickerRef = useRef(null);
  const savedTimerRef = useRef(null);

  useEffect(() => {
    setPresence(initial?.presence || "online");
    setEmoji(initial?.emoji || "💬");
    setText(initial?.text || "");
    setClearKey(resolveInitialClearKey(initial));
    setShowEmojiPicker(false);
  }, [initial]);

  useEffect(() => {
    onDraftChange?.({ presence, emoji, text });
  }, [presence, emoji, text, onDraftChange]);

  useEffect(() => {
    if (!showEmojiPicker) return;
    const handleOutside = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setShowEmojiPicker(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [showEmojiPicker]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) {
        clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  const isDark =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark");

  const handleSave = () => {
    const clearAt = computeClearAt(clearKey);
    const status = {
      presence,
      emoji,
      text: text.trim(),
      clearAfter: clearKey,
      clearAt,
    };
    saveStatus(userId, status);
    setSavedNotice(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setSavedNotice(false), 2000);
    onSaved?.(status);
  };

  const handleClear = () => {
    clearStatus(userId);
    setClearKey("never");
    setText("");
    setEmoji("💬");
    setPresence("online");
    setSavedNotice(false);
    onSaved?.(null);
  };

  return (
    <div className="space-y-5">
      <div>
        <label className="block text-sm font-medium text-rq-muted mb-2">
          Presence
        </label>
        <div className="grid grid-cols-3 gap-2">
          {PRESENCE_OPTIONS.map((opt) => {
            const selected = presence === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPresence(opt.key)}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors active:scale-[0.98] ${
                  selected
                    ? "border-rq-accent bg-rq-accent-soft text-rq-text font-medium"
                    : "border-rq-line bg-rq-elevated text-rq-text hover:bg-rq-hover"
                }`}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: opt.color }}
                />
                <span className="truncate">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-rq-muted mb-2">
          Custom message
        </label>
        <div className="relative flex items-center gap-2">
          <div ref={pickerRef} className="relative">
            <button
              type="button"
              onClick={() => setShowEmojiPicker((prev) => !prev)}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-rq-line bg-rq-elevated text-lg hover:bg-rq-hover transition-colors active:scale-[0.98]"
              aria-label="Choose status emoji"
              title="Choose status emoji"
            >
              {emoji}
            </button>
            {showEmojiPicker && (
              <div className="absolute left-0 top-full mt-2 z-50 shadow-xl">
                <Picker
                  theme={isDark ? "dark" : "light"}
                  onEmojiClick={(emojiObj) => {
                    setEmoji(emojiObj.emoji);
                    setShowEmojiPicker(false);
                  }}
                />
              </div>
            )}
          </div>
          <input
            type="text"
            maxLength={80}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="What's your status?"
            className="h-10 flex-1 rounded-lg border border-rq-line bg-rq-elevated px-3 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="rq-clear-after"
          className="block text-sm font-medium text-rq-muted mb-2"
        >
          Clear after
        </label>
        <select
          id="rq-clear-after"
          value={clearKey}
          onChange={(e) => setClearKey(e.target.value)}
          className="h-10 w-full rounded-lg border border-rq-line bg-rq-elevated px-3 text-sm text-rq-text focus:border-rq-accent focus:outline-none"
        >
          {CLEAR_OPTIONS.map((opt) => (
            <option key={opt.key} value={opt.key}>
              {opt.label}
            </option>
          ))}
        </select>
        {(() => {
          const previewClearAt =
            clearKey === "never"
              ? null
              : initial?.clearAfter === clearKey &&
                initial?.clearAt &&
                new Date(initial.clearAt).getTime() > Date.now()
              ? initial.clearAt
              : computeClearAt(clearKey);
          const hint = formatClearAt(previewClearAt);
          return hint ? (
            <p className="mt-1.5 text-xs text-rq-muted">{hint}</p>
          ) : null;
        })()}
      </div>

      <div>
        <label className="block text-sm font-medium text-rq-muted mb-2">
          Quick presets
        </label>
        <div className="grid grid-cols-2 gap-2">
          {QUICK_PRESETS.map((preset) => (
            <button
              key={preset.text}
              type="button"
              onClick={() => {
                setEmoji(preset.emoji);
                setText(preset.text);
                setPresence(preset.presence);
              }}
              className="flex items-center gap-2 rounded-xl border border-rq-line bg-rq-elevated px-3 py-2 text-left text-sm text-rq-text hover:bg-rq-hover transition-colors active:scale-[0.98]"
            >
              <span className="text-base">{preset.emoji}</span>
              <span className="truncate">{preset.text}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="pt-3 border-t border-rq-line flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleClear}
            className="text-sm text-rq-muted hover:text-rq-text transition-colors"
          >
            Clear status
          </button>
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-rq-accent rq-fade-in">
              <Check size={14} />
              <span>Status updated</span>
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg bg-rq-elevated px-4 py-2 text-sm text-rq-text hover:bg-rq-hover transition-colors active:scale-[0.98]"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            className="rounded-lg bg-rq-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 transition active:scale-[0.98]"
          >
            Save status
          </button>
        </div>
      </div>
    </div>
  );
}
