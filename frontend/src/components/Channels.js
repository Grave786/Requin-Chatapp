import React, { useState, useEffect, useCallback, useRef } from "react";
import { Hash, Lock, MoreHorizontal, Pin, VolumeX, Volume2, Eraser } from "lucide-react";
import axios from "axios";
import { host } from "../utilis/APIRoutes";
import { IoMdNotifications } from "react-icons/io";
import CreateChannel from "./AddChannel";
import { SidebarSection, SidebarItem, EmptyState, SidebarListSkeleton, ConfirmDialog } from "./ui";
import { readSidebarCache } from "../utilis/sidebarCache";

const Channels = ({ channels, currentChat, showChat, showChannel, setShowChat, setShowChannel, userDetails, changeChannel, socket, handleShowChannel, typingByConv = {}, refreshKey = 0, onChannelsLoaded, convPrefs = {}, onUpdateConvPref, onClearChatRequest }) => {
  const [contextMenu, setContextMenu] = useState(null);
  const [channelChats, setChannelChats] = useState(() => {
    const cached = readSidebarCache(userDetails?.orgId, userDetails?._id);
    return Array.isArray(cached?.channels) ? cached.channels : [];
  });
  const [joinChannels, setJoinChannels] = useState(new Set());
  const [currentSelectedChannel, setCurrentSelectedChannel] = useState(null);
  const [OpenChannelDetails, setOpenChannelDetails] = useState(false);
  const [notificationData, setNotificationData] = useState(null);
  const [pendingRejectChannel, setPendingRejectChannel] = useState(null);
  const [rejectingChannel, setRejectingChannel] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const fetchInFlight = useRef(false);

  const handleChangeChannel = (index, channel) => {
    setCurrentSelectedChannel(index);
    changeChannel(channel);
  };

  const fetchChannels = useCallback(async ({ background = false } = {}) => {
    if (!userDetails?._id || !userDetails?.role || fetchInFlight.current) return;
    fetchInFlight.current = true;
    if (!background) {
      setIsLoading(true);
    }
    try {
      const response = await axios.get(`${host}/api/channel/getChannels`, {
        params: {
          userId: userDetails._id,
          role: userDetails.role,
        },
      });

      if (response.data.success) {
        const filteredChannels = response.data.data.filter(
          (channel) => channel.status !== "rejected"
        );
        setChannelChats((prev) => {
          const sig = (arr) =>
            arr
              .map((c) => `${String(c?._id || "")}:${String(c?.name || "")}:${String(c?.status || "")}`)
              .join("|");
          return sig(prev) === sig(filteredChannels) ? prev : filteredChannels;
        });
        onChannelsLoaded?.(filteredChannels);

        const joinedChannels = new Set(
          filteredChannels
            .filter(
              (channel) =>
                channel.participants.some(
                  (participant) =>
                    String(participant.user?._id || participant.user) === String(userDetails._id)
                ) && channel.status === "approved"
            )
            .map((channel) => channel._id)
        );

        setJoinChannels(joinedChannels);
      }
    } catch (error) {
      console.error("Error fetching channels:", error);
    } finally {
      fetchInFlight.current = false;
      setIsLoading(false);
    }
  }, [userDetails?._id, userDetails?.role]);

  useEffect(() => {
    if (!userDetails?._id || !userDetails?.role) return;
    fetchChannels({ background: channelChats.length > 0 });
    const interval = setInterval(() => {
      fetchChannels({ background: true });
    }, 60000);
    return () => clearInterval(interval);
  }, [userDetails?._id, userDetails?.role, refreshKey, fetchChannels]);

  // Handle channel approval
  const handleApproval = async (channelId) => {
    try {
      const response = await axios.put(
        `${host}/api/channel/approve-channel/${channelId}/${userDetails._id}`
      );
      if (response.data.success) {
        socket.current.emit("channel-approve", {
          channelId,
          channelName: notificationData.channelName,
          createdBy: notificationData.createdBy,
          privacy: notificationData.privacy,
          creatorRole: notificationData.creatorRole,
        });

        setNotificationData(null);
        fetchChannels();
      } else {
        console.error("Approval failed: ", response.data.message);
      }
    } catch (error) {
      console.error("Error approving channel:", error);
    }
  };
  // Handle channel rejection
  const handleRejection = async (channelId) => {
    try {
      const response = await axios.put(
        `${host}/api/channel/reject-channel/${channelId}/${userDetails._id}`
      );

      if (response.data.success) {
        // Emit socket event to notify creator
        socket.current.emit("channel-reject", {
          channelId,
          channelName: notificationData.channelName,
          createdBy: notificationData.createdBy,
          privacy: notificationData.privacy,
          creatorRole: notificationData.creatorRole,
        });

        setNotificationData(null);
        fetchChannels();
      } else {
        console.error("Reject failed: ", response.data.message);
      }
    } catch (error) {
      console.error("Error rejecting channel:", error);
    }
  };

  // Listen for socket events
  useEffect(() => {
    if (socket.current) {
      socket.current.on("notify-admin", (data) => {
        console.log("Notification data received:", data);

        const { channelId, channelName, createdBy, message, creatorRole } =
          data;

        // Show the modal only if the current user is an admin
        if (userDetails?.role === "admin") {
          setNotificationData({
            channelId,
            channelName,
            createdBy,
            message: message || "Please review the request.",
            creatorRole,
          });
        } else {
          console.log("Notification not relevant to non-admin users.");
        }
      });

      socket.current.on("channel-approved", (data) => {
        console.log("Channel Approved:", data);

        if (data.createdBy === userDetails?.username) {
          alert(
            `Your channel "${data.channelName}" has been approved by the admin.`
          );
        }

        fetchChannels();
      });

      socket.current.on("channel-rejected", (data) => {
        if (data.createdBy === userDetails?.username) {
          alert(
            `Your channel "${data.channelName}" has been rejected by the admin.`
          );
        }
        fetchChannels();
      });
      // Cleanup listeners on unmount
      return () => {
        socket.current.off("notify-admin");
        socket.current.off("channel-approved");
        socket.current.off("channel-rejected");
      };
    }
  }, [socket, userDetails?.username]);

  const handleJoinChannel = async (channelId) => {
    try {
      const response = await axios.post(
        `${host}/api/channel/join-channel/${channelId}/${userDetails._id}`
      );
      console.log("response for join", response);

      if (response.data.success) {
        alert("Channel joined successfully!");
        alert(response.data.message);
        setJoinChannels((prev) => new Set([...prev, channelId])); // Update the state
        console.log("Joined channels:", joinChannels);
      } else {
        console.error("Join failed: ", response.data.message);
      }
    } catch (error) {
      console.error("Error joining channel:", error);
    }
  }
  return (
    <>
      <div className="px-2 py-1">
        <SidebarSection
          title="Channels"
          count={channelChats?.length || 0}
          onAdd={() => setOpenChannelDetails(true)}
        >
          {isLoading && channelChats.length === 0 ? (
            <SidebarListSkeleton count={4} avatarShape="square" />
          ) : channelChats?.length === 0 ? (
            <EmptyState
              icon={Hash}
              title="No channels"
              hint="Click + to create a channel"
            />
          ) : (
            channelChats?.map((channel, index) => {
              const isTyping = Object.keys(typingByConv[`channel:${channel._id}`] || {}).length > 0;
              return (
                <SidebarItem
                  key={channel._id}
                  icon={channel.privacy === "private" ? Lock : Hash}
                  label={channel.name}
                  active={currentChat?._id === channel._id || index === currentSelectedChannel}
                  menuSlot={
                    onClearChatRequest && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onClearChatRequest("channel", channel);
                        }}
                        title="Clear chat"
                        aria-label="Clear chat"
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-rq-muted hover:text-rq-text hover:bg-rq-elevated transition"
                      >
                        <MoreHorizontal size={14} />
                      </button>
                    )
                  }
                  menuSlot={
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const x = Math.min(window.innerWidth - 200, Math.max(8, e.clientX || 120));
                        const y = Math.min(window.innerHeight - 230, Math.max(8, e.clientY || 120));
                        setContextMenu({ item: channel, x, y });
                      }}
                      title="Channel options"
                      aria-label="Channel options"
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-rq-muted hover:text-rq-text hover:bg-rq-elevated transition"
                    >
                      <MoreHorizontal size={14} />
                    </button>
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    const x = Math.min(window.innerWidth - 200, Math.max(8, e.clientX || 120));
                    const y = Math.min(window.innerHeight - 230, Math.max(8, e.clientY || 120));
                    setContextMenu({ item: channel, x, y });
                  }}
                  trailing={
                    (() => {
                      const pref = convPrefs[`channel:${String(channel._id)}`];
                      const isPinned = Boolean(pref?.pinned);
                      const isMuted = Boolean(
                        pref?.mutedUntil && new Date(pref.mutedUntil).getTime() > Date.now()
                      );
                      return (
                        <span className="flex items-center gap-1">
                          {isTyping ? (
                            <span className="text-[11px] font-medium text-rq-accent animate-pulse truncate">
                              typing...
                            </span>
                          ) : channel.status === "pending" ? (
                            <span className="text-[10px] font-medium text-rq-faint">
                              Pending
                            </span>
                          ) : null}
                          {isMuted ? <VolumeX size={12} className="text-rq-muted shrink-0" /> : null}
                          {isPinned ? <Pin size={12} className="text-rq-muted shrink-0 rotate-45" /> : null}
                        </span>
                      );
                    })()
                  }
                  onClick={() => {
                    setCurrentSelectedChannel(index);
                    handleChangeChannel(index, channel);
                    handleShowChannel();
                  }}
                />
              );
            })
          )}
        </SidebarSection>
      </div>

      {OpenChannelDetails && (
        <CreateChannel
          OpenChannelDetails={OpenChannelDetails}
          closeChannelDetails={() => setOpenChannelDetails(false)}
          userDetails={userDetails}
          onChannelCreated={fetchChannels}
          socket={socket}
        />
      )}

      {/* Notification Modal */}
      {notificationData && (
        <div
          className="fixed inset-0 flex items-center justify-center bg-black/50 z-50"
          onClick={() => setNotificationData(null)}
        >
          <div
            className="bg-rq-panel border border-rq-line p-6 sm:p-8 rounded-2xl shadow-xl w-full max-w-md sm:max-w-lg relative rq-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Section */}
            <div className="flex items-center space-x-4 mb-6">
              <IoMdNotifications size={36} className="text-rq-accent" />
              <h3 className="text-xl font-semibold text-rq-text">
                New Channel Notification
              </h3>
            </div>

            {/* Content Section */}
            <div className="text-rq-muted space-y-3">
              <p className="text-sm text-rq-text">
                A new channel <strong>"{notificationData.channelName}"</strong>{" "}
                was created by <strong>{notificationData.createdBy}</strong>.
              </p>
              <p className="text-xs text-rq-muted">
                {notificationData.message || "Please review the request."}
              </p>
            </div>

            {/* Divider */}
            <div className="my-5 border-t border-rq-line"></div>

            {/* Action Buttons */}
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setPendingRejectChannel(notificationData)}
                className="px-4 py-2 rounded-lg border border-rq-danger text-rq-danger text-sm font-medium hover:bg-rq-hover transition"
              >
                Reject
              </button>
              <button
                onClick={() => handleApproval(notificationData.channelId)}
                className="px-4 py-2 rounded-lg bg-rq-accent text-white text-sm font-medium hover:opacity-90 transition"
              >
                Approve
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingRejectChannel)}
        title="Reject this channel?"
        message={`"${pendingRejectChannel?.channelName || "This channel"}" will be rejected and cannot be approved later.`}
        confirmLabel="Reject"
        tone="danger"
        loading={rejectingChannel}
        onConfirm={async () => {
          if (!pendingRejectChannel) return;
          setRejectingChannel(true);
          try {
            await handleRejection(pendingRejectChannel.channelId);
            setPendingRejectChannel(null);
          } finally {
            setRejectingChannel(false);
          }
        }}
        onCancel={() => setPendingRejectChannel(null)}
      />
      {contextMenu && (
        <div
          className="fixed inset-0 z-50"
          onClick={() => setContextMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setContextMenu(null);
          }}
        >
          <div
            style={{ top: contextMenu.y, left: contextMenu.x }}
            onClick={(e) => e.stopPropagation()}
            className="fixed w-48 rounded-xl border border-rq-line bg-rq-panel shadow-xl py-1 text-xs"
          >
            {(() => {
              const cid = String(contextMenu.item?._id || "");
              const pref = convPrefs[`channel:${cid}`];
              const isPinned = Boolean(pref?.pinned);
              const isMuted = Boolean(
                pref?.mutedUntil && new Date(pref.mutedUntil).getTime() > Date.now()
              );
              return (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setContextMenu(null);
                      onUpdateConvPref?.({
                        conversationType: "channel",
                        conversationId: cid,
                        pinned: !isPinned,
                      });
                    }}
                    className="w-full px-3 py-2 text-left text-rq-text hover:bg-rq-hover flex items-center gap-2"
                  >
                    <Pin size={14} />
                    <span>{isPinned ? "Unpin channel" : "Pin channel"}</span>
                  </button>
                  {isMuted ? (
                    <button
                      type="button"
                      onClick={() => {
                        setContextMenu(null);
                        onUpdateConvPref?.({
                          conversationType: "channel",
                          conversationId: cid,
                          muteDuration: "off",
                        });
                      }}
                      className="w-full px-3 py-2 text-left text-rq-text hover:bg-rq-hover flex items-center gap-2"
                    >
                      <Volume2 size={14} />
                      <span>Unmute notifications</span>
                    </button>
                  ) : (
                    [
                      { id: "8h", label: "Mute for 8 hours" },
                      { id: "1w", label: "Mute for 1 week" },
                      { id: "always", label: "Mute always" },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setContextMenu(null);
                          onUpdateConvPref?.({
                            conversationType: "channel",
                            conversationId: cid,
                            muteDuration: opt.id,
                          });
                        }}
                        className="w-full px-3 py-2 text-left text-rq-text hover:bg-rq-hover flex items-center gap-2"
                      >
                        <VolumeX size={14} />
                        <span>{opt.label}</span>
                      </button>
                    ))
                  )}
                  {onClearChatRequest && (
                    <button
                      type="button"
                      onClick={() => {
                        const it = contextMenu.item;
                        setContextMenu(null);
                        onClearChatRequest("channel", it);
                      }}
                      className="w-full px-3 py-2 text-left text-red-500 hover:bg-rq-hover flex items-center gap-2 border-t border-rq-line mt-1 pt-2"
                    >
                      <Eraser size={14} />
                      <span>Clear chat</span>
                    </button>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}
    </>
  );
};

export default Channels;
