const rawHost = (
  process.env.REACT_APP_API_URL ||
  (process.env.NODE_ENV === "development"
    ? "http://localhost:5000"
    : "https://requin-chatapp-h795.onrender.com")
).trim();

const normalizedHost = /^:?\d+$/.test(rawHost)
  ? `http://localhost:${rawHost.replace(/^:/, "")}`
  : /^https?:\/\//i.test(rawHost)
    ? rawHost
    : `http://${rawHost}`;

export const host = normalizedHost.replace(/\/+$/, "");
export const registerRoute = `${host}/api/auth/register`
export const loginRoute = `${host}/api/auth/login`
export const allUsersRoute = `${host}/api/auth/allusers`
export const updateUserDetails = `${host}/api/auth/updateUserDetails`
export const fetchingCurrentUserDetails = `${host}/api/auth/fetchingCurrentUserDetails`
export const logoutRoute = `${host}/api/auth/logoutRoute`
export const sendMessageRoute = `${host}/api/messages/addmsg`
export const getAllMessageRoute = `${host}/api/messages/getmsg`
export const getAllMessageHistory = `${host}/api/messages/getallmsgHistory`
export const sendFileRoute = `${host}/api/messages/get-files`
export const openFileRoute = `${host}/api/messages/open-files`
export const sendAudioRoute = `${host}/api/messages/get-audio`
export const getCallToken = `${host}/api/calls/generate-token`
export const getGroupMessagesRoute = `${host}/api/messages/group`
export const sendMessageToGroupRoute = `${host}/api/messages/addMsg-to-grp`
export const allGroupRoute = `${host}/api/chat/allChats`
export const updateGroupRoute = `${host}/api/chat/rename`
export const leaveGroupRoute = `${host}/api/chat/removeGroup`
export const sendGroupFileRoute = `${host}/api/messages`
export const sendGroupAudioRoute = `${host}/api/messages/getVoiceFiles`
//export const voiceCallRoute =`${host}/api/messages/start-voice-call`
export const videoCallRoute = `${host}/api/messages/start-video-call`
export const voiceCallRoute = `${host}/api/messages/start-voice-call`
export const GroupvoiceCallRoute = `${host}/api/messages/start-group-call`
export const GroupvideoCallRoute = `${host}/api/messages/start-group-video-call`
export const exitGroupRoute = `${host}/api/chat/exitGroup`
export const removeParticipant = `${host}/api/chat/removeParticipant`
export const sendMessageToChannel = `${host}/api/messages/addMsg-to-channel`
export const getChannelMessagesRoute = `${host}/api/messages/channel`
export const sendChannelFileRoute = `${host}/api/messages`
export const sendChannelAudioRoute = `${host}/api/messages/get-channel-audio`
export const recentChatsRoute = `${host}/api/messages/recent`
export const notificationsRoute = `${host}/api/notifications`
export const vapidPublicKeyRoute = `${host}/api/notifications/vapid-public-key`
export const pushSubscribeRoute = `${host}/api/notifications/push/subscribe`
export const pushUnsubscribeRoute = `${host}/api/notifications/push/unsubscribe`
export const markDeliveredRoute = `${host}/api/messages/mark-delivered`
export const markReadRoute = `${host}/api/messages/mark-read`
export const finalizeCallRoute = `${host}/api/messages/call`
export const threadsRoute = `${host}/api/messages/threads`
export const savedItemsRoute = `${host}/api/saved`
export const savedItemIdsRoute = `${host}/api/saved/ids`
export const userStatusRoute = `${host}/api/auth/status`
export const adminUsersRoute = `${host}/api/auth/admin/users`
export const adminUserDiagnosticsRoute = (userId) => `${host}/api/auth/admin/users/${userId}/diagnostics`
export const adminChatHistoryRoute = `${host}/api/messages/admin/conversations`
export const messageReactRoute = (messageId) => `${host}/api/messages/${messageId}/react`
export const iceServersRoute = `${host}/api/calls/ice-servers`
export const messageDownloadRoute = (messageId) => `${host}/api/messages/${messageId}/download`
export const deleteMessageRoute = (messageId) => `${host}/api/messages/${messageId}`
export const bulkDeleteMessagesRoute = `${host}/api/messages/bulk-delete`
export const clearChatRoute = `${host}/api/chat/clear`
export const chatPreferencesRoute = `${host}/api/chat/preferences`
export const updateChatPreferenceRoute = (type, conversationId) => `${host}/api/chat/preferences/${type}/${conversationId}`
export const chatWallpaperRoute = (type, conversationId) => `${host}/api/chat/preferences/${type}/${conversationId}/wallpaper`
export const searchMessagesRoute = `${host}/api/messages/search`
export const uploadsConfigRoute = `${host}/api/uploads/config`
export const uploadsInitRoute = `${host}/api/uploads/init`
export const uploadsCompleteRoute = `${host}/api/uploads/complete`
export const uploadsAbortRoute = `${host}/api/uploads/abort`