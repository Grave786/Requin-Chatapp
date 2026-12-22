import React, { useMemo } from "react";
import { Linking, StyleSheet, Text } from "react-native";
import { useTheme } from "../theme/theme";
import { parseRichText } from "../utils/richText";

const LINK_REGEX =
  /(https?:\/\/[^\s]+|www\.[^\s]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|\+?\d[\d\s\-()]{6,}\d)/g;

function openMatchedLink(raw) {
  const val = String(raw || "").trim();
  if (!val) return;
  let url = val;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
    url = `mailto:${val}`;
  } else if (/^www\./i.test(val)) {
    url = `https://${val}`;
  } else if (!/^https?:\/\//i.test(val)) {
    const digits = val.replace(/[^\d+]/g, "");
    url = `tel:${digits}`;
  }
  Linking.openURL(url).catch(() => {});
}

function renderLinkifiedText(str, inheritedStyle, linkColor, keyPrefix) {
  const text = String(str || "");
  if (!text) return text;
  const parts = [];
  let lastIndex = 0;
  LINK_REGEX.lastIndex = 0;
  let match;
  let idx = 0;
  while ((match = LINK_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const matched = match[0];
    parts.push(
      <Text
        key={`${keyPrefix}-lnk-${idx++}`}
        onPress={() => openMatchedLink(matched)}
        style={[
          inheritedStyle,
          {
            color: linkColor,
            textDecorationLine: "underline",
          },
        ]}
      >
        {matched}
      </Text>
    );
    lastIndex = match.index + matched.length;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts.length > 0 ? parts : text;
}

function mergeTextDecoration(existing, add) {
  if (!existing || existing === "none") return add;
  if (existing.includes(add)) return existing;
  if (
    (existing === "line-through" && add === "underline") ||
    (existing === "underline" && add === "line-through")
  ) {
    return "underline line-through";
  }
  return add;
}

function renderTokens(tokens, inheritedStyle = {}, linkColor, keyPrefix = "rt") {
  return tokens.map((tok, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (tok.type === "text") {
      return renderLinkifiedText(tok.value, inheritedStyle, linkColor, key);
    }
    const nextStyle = { ...inheritedStyle };
    if (tok.type === "bold") {
      nextStyle.fontWeight = "700";
    } else if (tok.type === "italic") {
      nextStyle.fontStyle = "italic";
    } else if (tok.type === "underline") {
      nextStyle.textDecorationLine = mergeTextDecoration(
        nextStyle.textDecorationLine,
        "underline"
      );
    }
    const children = renderTokens(tok.children || [], nextStyle, linkColor, key);
    return (
      <Text key={key} style={nextStyle}>
        {children}
      </Text>
    );
  });
}

export default function RichText({
  text = "",
  style,
  numberOfLines,
  selectable = false,
}) {
  const { theme } = useTheme();
  const linkColor = theme.tickSeen || theme.accent;
  const raw = String(text ?? "");
  const flatStyle = useMemo(() => StyleSheet.flatten(style) || {}, [style]);
  const tokens = useMemo(() => parseRichText(raw), [raw]);

  if (!raw) {
    return (
      <Text style={style} numberOfLines={numberOfLines} selectable={selectable}>
        {""}
      </Text>
    );
  }

  return (
    <Text style={style} numberOfLines={numberOfLines} selectable={selectable}>
      {renderTokens(
        tokens,
        {
          textDecorationLine: flatStyle.textDecorationLine,
        },
        linkColor
      )}
    </Text>
  );
}
