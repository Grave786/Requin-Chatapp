import React from "react";

const MARKERS = [
  { token: "++", type: "underline" },
  { token: "*", type: "bold" },
  { token: "_", type: "italic" },
];

const BOUNDARY_PUNCT_BEFORE = /[\s(\[{"'.,;:!?<>/\-]/;
const BOUNDARY_PUNCT_AFTER = /[\s)\]}"'.,;:!?<>/\-]/;
const URL_RE = /(?:https?:\/\/|www\.)[^\s]+/gi;

function getUrlRanges(line) {
  const ranges = [];
  URL_RE.lastIndex = 0;
  let m;
  while ((m = URL_RE.exec(line)) !== null) {
    ranges.push([m.index, m.index + m[0].length]);
  }
  return ranges;
}

function isInsideRanges(idx, ranges) {
  for (let i = 0; i < ranges.length; i++) {
    if (idx >= ranges[i][0] && idx < ranges[i][1]) return true;
  }
  return false;
}

function isWordChar(ch) {
  return Boolean(ch) && /[A-Za-z0-9]/.test(ch);
}

function isValidOpenAt(line, idx, markerToken, urlRanges) {
  if (isInsideRanges(idx, urlRanges)) return false;
  const mLen = markerToken.length;
  const afterIdx = idx + mLen;
  if (afterIdx >= line.length) return false;
  if (/\s/.test(line[afterIdx])) return false;
  if (line.slice(afterIdx, afterIdx + mLen) === markerToken) return false;

  if (idx === 0) return true;
  const prev = line[idx - 1];
  if (BOUNDARY_PUNCT_BEFORE.test(prev)) return true;
  // Allow nested opening markers like *_text_*
  if (prev === "*" || prev === "_" || prev === "+") return true;
  return !isWordChar(prev);
}

function isValidCloseAt(line, idx, markerToken, startContentIdx, urlRanges) {
  if (idx <= startContentIdx) return false;
  if (isInsideRanges(idx, urlRanges)) return false;
  const prev = line[idx - 1];
  if (/\s/.test(prev)) return false;

  const afterIdx = idx + markerToken.length;
  if (afterIdx >= line.length) return true;
  const next = line[afterIdx];
  if (BOUNDARY_PUNCT_AFTER.test(next)) return true;
  if (next === "*" || next === "_" || next === "+") return true;
  return !isWordChar(next);
}

function findClosingIndex(line, startContentIdx, markerToken, urlRanges, activeTypes) {
  const mLen = markerToken.length;
  for (let i = startContentIdx + 1; i <= line.length - mLen; i++) {
    if (line.slice(i, i + mLen) === markerToken) {
      if (isValidCloseAt(line, i, markerToken, startContentIdx, urlRanges)) {
        return i;
      }
    }
  }
  return -1;
}

function parseLineSegment(line, start, end, urlRanges, activeTypes) {
  const tokens = [];
  let i = start;
  let plainBuf = "";

  const flushPlain = () => {
    if (plainBuf) {
      tokens.push({ type: "text", value: plainBuf });
      plainBuf = "";
    }
  };

  while (i < end) {
    let matched = null;
    for (let m = 0; m < MARKERS.length; m++) {
      const def = MARKERS[m];
      if (activeTypes.has(def.type)) continue;
      if (
        i + def.token.length <= end &&
        line.slice(i, i + def.token.length) === def.token &&
        isValidOpenAt(line, i, def.token, urlRanges)
      ) {
        const closeIdx = findClosingIndex(
          line,
          i + def.token.length,
          def.token,
          urlRanges,
          activeTypes
        );
        if (closeIdx !== -1 && closeIdx < end) {
          matched = { def, closeIdx };
          break;
        }
      }
    }

    if (matched) {
      flushPlain();
      const { def, closeIdx } = matched;
      const nextActive = new Set(activeTypes);
      nextActive.add(def.type);
      const children = parseLineSegment(
        line,
        i + def.token.length,
        closeIdx,
        urlRanges,
        nextActive
      );
      tokens.push({ type: def.type, children });
      i = closeIdx + def.token.length;
    } else {
      plainBuf += line[i];
      i += 1;
    }
  }

  flushPlain();
  return tokens;
}

export function parseRichText(text) {
  const raw = String(text ?? "");
  if (!raw) return [];
  const lines = raw.split("\n");
  const result = [];
  for (let idx = 0; idx < lines.length; idx++) {
    if (idx > 0) {
      result.push({ type: "text", value: "\n" });
    }
    const line = lines[idx];
    if (!line) continue;
    const urlRanges = getUrlRanges(line);
    const lineTokens = parseLineSegment(line, 0, line.length, urlRanges, new Set());
    for (let t = 0; t < lineTokens.length; t++) {
      result.push(lineTokens[t]);
    }
  }
  return result;
}

function renderTokenList(tokens, renderLeaf, keyPrefix = "rt") {
  return tokens.map((tok, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (tok.type === "text") {
      return (
        <React.Fragment key={key}>
          {renderLeaf ? renderLeaf(tok.value) : tok.value}
        </React.Fragment>
      );
    }
    const children = renderTokenList(tok.children || [], renderLeaf, key);
    if (tok.type === "bold") {
      return (
        <strong key={key} className="font-bold">
          {children}
        </strong>
      );
    }
    if (tok.type === "italic") {
      return (
        <em key={key} className="italic">
          {children}
        </em>
      );
    }
    if (tok.type === "underline") {
      return (
        <u key={key} className="underline underline-offset-2">
          {children}
        </u>
      );
    }
    return <React.Fragment key={key}>{children}</React.Fragment>;
  });
}

export function renderRichText(text, renderLeaf = null) {
  const tokens = parseRichText(text);
  if (tokens.length === 0) return "";
  return renderTokenList(tokens, renderLeaf);
}

function tokensToPlain(tokens) {
  let out = "";
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === "text") {
      out += tok.value;
    } else if (Array.isArray(tok.children)) {
      out += tokensToPlain(tok.children);
    }
  }
  return out;
}

export function stripRichText(text) {
  const raw = String(text ?? "");
  if (!raw) return "";
  return tokensToPlain(parseRichText(raw));
}

export function applyFormatShortcut(textarea, marker, onSyncValue) {
  if (!textarea || !marker) return;
  const value = textarea.value || "";
  const start = textarea.selectionStart ?? value.length;
  const end = textarea.selectionEnd ?? value.length;
  const mLen = marker.length;

  let replaceStart = start;
  let replaceEnd = end;
  let replacement = "";
  let nextSelStart = start;
  let nextSelEnd = end;

  if (start === end) {
    replacement = `${marker}${marker}`;
    nextSelStart = start + mLen;
    nextSelEnd = start + mLen;
  } else {
    const selected = value.slice(start, end);
    const before = value.slice(0, start);
    const after = value.slice(end);

    if (
      selected.length >= mLen * 2 &&
      selected.startsWith(marker) &&
      selected.endsWith(marker)
    ) {
      replacement = selected.slice(mLen, selected.length - mLen);
      nextSelStart = start;
      nextSelEnd = start + replacement.length;
    } else if (before.endsWith(marker) && after.startsWith(marker)) {
      replaceStart = start - mLen;
      replaceEnd = end + mLen;
      replacement = selected;
      nextSelStart = replaceStart;
      nextSelEnd = replaceStart + selected.length;
    } else {
      replacement = `${marker}${selected}${marker}`;
      nextSelStart = start + mLen;
      nextSelEnd = start + mLen + selected.length;
    }
  }

  textarea.focus();
  textarea.setSelectionRange(replaceStart, replaceEnd);

  let insertedViaExec = false;
  try {
    if (typeof document.execCommand === "function") {
      insertedViaExec = document.execCommand("insertText", false, replacement);
    }
  } catch {
    insertedViaExec = false;
  }

  if (!insertedViaExec) {
    textarea.setRangeText(replacement, replaceStart, replaceEnd, "end");
    onSyncValue?.(textarea.value);
    try {
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    } catch {
      // ignore synthetic event errors
    }
  } else {
    onSyncValue?.(textarea.value);
  }

  requestAnimationFrame(() => {
    try {
      textarea.setSelectionRange(nextSelStart, nextSelEnd);
    } catch {
      // ignore
    }
  });
}
