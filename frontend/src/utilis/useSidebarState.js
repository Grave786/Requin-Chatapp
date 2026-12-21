import { useCallback, useEffect, useState } from "react";

export function getSidebarKey(userDetails) {
  if (!userDetails || typeof userDetails !== "object") return "";
  const uid = String(
    userDetails._id || userDetails.id || userDetails.userId || userDetails.hrmsId || ""
  ).trim();
  if (!uid || uid === "undefined" || uid === "null") return "";

  const rawOrg =
    userDetails.orgId ??
    userDetails.organizationId ??
    userDetails.org_id ??
    userDetails.organization?._id ??
    "";
  const orgStr = String(rawOrg ?? "").trim();
  const oid =
    !orgStr || orgStr === "undefined" || orgStr === "null" ? "default" : orgStr;

  return `requin:sidebar:${oid}:${uid}`;
}

const DEFAULT_STATE = { collapsed: false, pinned: false };

function readSidebarState(key) {
  if (!key) return DEFAULT_STATE;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw);
    return {
      collapsed: Boolean(parsed?.collapsed),
      pinned: Boolean(parsed?.pinned),
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function writeSidebarState(key, state) {
  if (!key) return;
  try {
    localStorage.setItem(
      key,
      JSON.stringify({
        collapsed: Boolean(state?.collapsed),
        pinned: Boolean(state?.pinned),
      })
    );
  } catch {
    // ignore storage errors
  }
}

export function useSidebarState(userDetails) {
  const storageKey = getSidebarKey(userDetails);
  const [state, setState] = useState(() => readSidebarState(storageKey));

  useEffect(() => {
    setState(readSidebarState(storageKey));
  }, [storageKey]);

  const updateState = useCallback(
    (updater) => {
      setState((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        writeSidebarState(storageKey, next);
        return next;
      });
    },
    [storageKey]
  );

  const toggleSidebar = useCallback(() => {
    updateState((prev) =>
      prev.collapsed
        ? { collapsed: false, pinned: true }
        : { collapsed: true, pinned: false }
    );
  }, [updateState]);

  const expandSidebar = useCallback(() => {
    updateState({ collapsed: false, pinned: true });
  }, [updateState]);

  const collapseIfNotPinned = useCallback(() => {
    updateState((prev) => {
      if (prev.pinned || prev.collapsed) return prev;
      return { collapsed: true, pinned: false };
    });
  }, [updateState]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleSidebar]);

  return {
    collapsed: state.collapsed,
    pinned: state.pinned,
    toggleSidebar,
    expandSidebar,
    collapseIfNotPinned,
  };
}
