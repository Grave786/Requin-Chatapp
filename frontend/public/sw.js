/* Requin Chat Service Worker for Web Push Notifications */

const recentPushDedupeIds = new Set();

function rememberPushId(id) {
  if (!id) return false;
  if (recentPushDedupeIds.has(id)) return true;
  recentPushDedupeIds.add(id);
  if (recentPushDedupeIds.size > 150) {
    const first = recentPushDedupeIds.values().next().value;
    recentPushDedupeIds.delete(first);
  }
  return false;
}

function buildSafeConversationUrl(data = {}) {
  try {
    const baseOrigin = self.location.origin;
    if (typeof data.url === "string" && data.url.startsWith("/") && !data.url.startsWith("//")) {
      const parsed = new URL(data.url, baseOrigin);
      if (parsed.origin === baseOrigin) {
        return parsed.pathname + parsed.search;
      }
    }
    const params = new URLSearchParams();
    if (data.type) params.set("notifType", String(data.type));
    if (data.conversationId) params.set("notifConv", String(data.conversationId));
    if (data.notificationId) params.set("notifId", String(data.notificationId));
    if (data.messageId) params.set("notifMsg", String(data.messageId));
    const qs = params.toString();
    return qs ? `/?${qs}` : "/";
  } catch {
    return "/";
  }
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch (e) {
    payload = { title: "Requin Chat", body: event.data.text() };
  }

  const data = payload.data || {};
  const dedupeKey = data.dedupeId || data.notificationId || "";
  if (dedupeKey && rememberPushId(dedupeKey)) {
    return;
  }

  const safeUrl = buildSafeConversationUrl(data);
  const title = payload.title || "Requin Chat";
  const options = {
    body: payload.body || "New notification",
    icon: payload.icon || "/favicon.ico",
    badge: "/favicon.ico",
    tag: payload.tag || "requin-chat-notification",
    renotify: true,
    silent: false,
    data: {
      ...data,
      url: safeUrl,
    },
  };

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        const hasFocusedVisibleClient = clientList.some(
          (client) =>
            client.focused && client.visibilityState === "visible"
        );
        if (hasFocusedVisibleClient) {
          return undefined;
        }
        return self.registration.showNotification(title, options);
      })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetPath = buildSafeConversationUrl(data);
  const targetFullUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clientList) => {
        const sameOriginClients = clientList.filter((client) => {
          try {
            return new URL(client.url).origin === self.location.origin;
          } catch {
            return false;
          }
        });

        const chatClient =
          sameOriginClients.find((client) => {
            try {
              return new URL(client.url).pathname === "/";
            } catch {
              return false;
            }
          }) || sameOriginClients[0];

        if (chatClient) {
          try {
            if ("focus" in chatClient) {
              await chatClient.focus();
            }
          } catch {
            // Focus can be restricted in some browser contexts
          }

          let isAtRoot = false;
          try {
            isAtRoot = new URL(chatClient.url).pathname === "/";
          } catch {
            isAtRoot = false;
          }

          if (isAtRoot) {
            chatClient.postMessage({
              type: "OPEN_CONVERSATION",
              ...data,
              url: targetPath,
            });
            return chatClient;
          }

          if ("navigate" in chatClient) {
            return chatClient.navigate(targetFullUrl);
          }
        }

        if (self.clients.openWindow) {
          return self.clients.openWindow(targetFullUrl);
        }
        return undefined;
      })
  );
});
