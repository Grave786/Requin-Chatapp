import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import axios from "axios";
import {
  X,
  Send,
  Paperclip,
  MessageSquareText,
  FileText,
  Pencil,
  Trash2,
  Check,
} from "lucide-react";
import { threadsRoute, deleteMessageRoute } from "../../utilis/APIRoutes";
import { uploadFileDirectToSpaces } from "../../utilis/uploadToSpaces";
import { DownloadProgressButton, openInlineFile } from "../../utilis/downloadFile";
import { applyFormatShortcut, renderRichText } from "../../utilis/richText";
import { getPastedFiles, hasNonEmptyPlainText } from "../../utilis/clipboardFiles";
import ReadableBytes from "../../utilis/ReadableBytes";
import { Avatar, IconButton, Spinner, AudioPlayer, EmptyState } from "../ui";
import { isResolvableProfile, openUserProfile } from "../../api/chatUsers";
import { DeleteMessageDialog } from "./DeleteMessageDialog";
import { FileSendDialog, UPLOAD_ACCEPT_ATTR } from "./FileSendDialog";

function formatTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function renderReplyContent(msg, replyId = "") {
  const text = msg?.message || "";
  const isUrl = typeof text === "string" && text.startsWith("http");
  let pathname = "";
  if (isUrl) {
    try {
      pathname = new URL(text).pathname.toLowerCase();
    } catch {
      pathname = text.split("?")[0].split("#")[0].toLowerCase();
    }
  }
  const isImage =
    isUrl && /\.(jpe?g|png|webp|gif)$/i.test(pathname);
  const isPdf = isUrl && pathname.endsWith(".pdf");
  const isAudio =
    isUrl && /\.(webm|weba|ogg|opus|mp3|wav|m4a|aac)$/i.test(pathname);

  if (msg?.isDeleted) {
    return <p className="text-xs italic text-rq-faint">This message was deleted</p>;
  }
  if (isImage) {
    return (
      <img
        src={text}
        alt="Attachment"
        onClick={() => window.open(text, "_blank")}
        className="mt-1 max-w-[240px] max-h-48 rounded-lg object-cover border border-rq-line cursor-pointer"
      />
    );
  }
  if (isAudio) {
    return (
      <div className="mt-1">
        <AudioPlayer src={text} compact />
      </div>
    );
  }
  if (isPdf || (isUrl && msg?.messageDetails?.fileName)) {
    const fileName = msg?.messageDetails?.fileName || (isPdf ? "PDF Document" : "File");
    const fileSize = Number(msg?.messageDetails?.fileSize || 0);
    return (
      <div className="mt-1 inline-flex items-center gap-2.5 rounded-lg border border-rq-line bg-rq-elevated px-3 py-2 max-w-full">
        <button
          type="button"
          onClick={() => openInlineFile(replyId, text)}
          className="inline-flex items-center gap-2 text-left hover:opacity-85 transition min-w-0 flex-1"
        >
          {isPdf ? (
            <FileText size={16} className="text-rq-accent shrink-0" />
          ) : (
            <Paperclip size={14} className="text-rq-accent shrink-0" />
          )}
          <div className="min-w-0">
            <p className="text-xs font-medium text-rq-text truncate">{fileName}</p>
            {fileSize > 0 && (
              <p className="text-[10px] text-rq-muted">{ReadableBytes(fileSize)}</p>
            )}
          </div>
        </button>
        <DownloadProgressButton
          messageId={replyId}
          url={text}
          fileName={fileName}
          fileSize={fileSize}
          compact
        />
      </div>
    );
  }
  return (
    <p className="text-sm text-rq-text whitespace-pre-wrap break-words leading-relaxed">
      {renderRichText(text)}
    </p>
  );
}

export default function ThreadPanel({
  parentMessage,
  currentChat,
  userDetails,
  socket,
  socketStatus,
  socketReconnectKey,
  onClose,
  onParentUpdated,
}) {
  const parentId = String(
    parentMessage?.id || parentMessage?.Id || parentMessage?._id || ""
  );
  const [parent, setParent] = useState(parentMessage);
  const [replies, setReplies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [error, setError] = useState("");
  const [replyText, setReplyText] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);
  const [sending, setSending] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [pendingUploadFiles, setPendingUploadFiles] = useState([]);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  const fileInputRef = useRef(null);
  const replyTextareaRef = useRef(null);
  const dragCounterRef = useRef(0);
  const listRef = useRef(null);
  const prependSnapshotRef = useRef(null);
  const bottomRef = useRef(null);

  const mergeReplies = useCallback((existing, incoming, prepend = false) => {
    const map = new Map();
    const list = prepend ? [...incoming, ...existing] : [...existing, ...incoming];
    for (const r of list) {
      const key = String(r.id || r.Id || r._id || "");
      if (key) map.set(key, r);
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );
  }, []);

  const loadThread = useCallback(
    async ({ before = null, appendOlder = false } = {}) => {
      if (!parentId) return;
      if (appendOlder) setLoadingMore(true);
      else setLoading(true);
      setError("");

      try {
        if (before && listRef.current) {
          prependSnapshotRef.current = {
            height: listRef.current.scrollHeight,
            top: listRef.current.scrollTop,
          };
        }
        const res = await axios.get(`${threadsRoute}/${parentId}`, {
          params: { limit: 30, ...(before ? { before } : {}) },
        });
        if (res.data?.status) {
          if (res.data.parent) setParent(res.data.parent);
          const incoming = Array.isArray(res.data.replies) ? res.data.replies : [];
          setReplies((prev) =>
            before ? mergeReplies(prev, incoming, true) : mergeReplies([], incoming, false)
          );
          setHasMore(Boolean(res.data.hasMore));
          setNextCursor(res.data.nextCursor || null);
          if (!before) {
            setTimeout(() => {
              bottomRef.current?.scrollIntoView({ behavior: "smooth" });
            }, 60);
          }
        }
      } catch (err) {
        setError(err?.response?.data?.msg || "Could not load thread replies");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [parentId, mergeReplies]
  );

  useEffect(() => {
    loadThread();
  }, [loadThread, socketReconnectKey]);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el || !prependSnapshotRef.current) return;
    el.scrollTop =
      el.scrollHeight - prependSnapshotRef.current.height + prependSnapshotRef.current.top;
    prependSnapshotRef.current = null;
  }, [replies]);

  useEffect(() => {
    const sock = socket?.current;
    if (!sock || !parentId) return;

    const handleReplyReceived = (payload) => {
      if (String(payload?.parentMessageId || "") !== parentId) return;
      if (payload?.reply) {
        setReplies((prev) => mergeReplies(prev, [payload.reply], false));
        setTimeout(() => {
          bottomRef.current?.scrollIntoView({ behavior: "smooth" });
        }, 50);
      }
      if (payload?.parentUpdate) {
        onParentUpdated?.(payload.parentUpdate);
      }
    };

    const handleReplyUpdated = (payload) => {
      if (String(payload?.parentMessageId || "") !== parentId) return;
      setReplies((prev) =>
        prev.map((r) =>
          String(r.id || r.Id) === String(payload.replyId)
            ? { ...r, message: payload.message, editedAt: payload.editedAt }
            : r
        )
      );
    };

    const handleReplyDeleted = (payload) => {
      if (String(payload?.parentMessageId || "") !== parentId) return;
      setReplies((prev) =>
        prev.map((r) =>
          String(r.id || r.Id) === String(payload.replyId)
            ? { ...r, isDeleted: true, message: "This message was deleted", messageDetails: null }
            : r
        )
      );
      if (payload?.parentUpdate) {
        onParentUpdated?.(payload.parentUpdate);
      }
    };

    const handleMessageDeleted = ({ messageId, scope }) => {
      const targetId = String(messageId || "");
      if (!targetId) return;
      if (scope === "me") {
        setReplies((prev) =>
          prev.filter((r) => String(r.id || r.Id || "") !== targetId)
        );
      } else {
        setReplies((prev) =>
          prev.map((r) =>
            String(r.id || r.Id || "") === targetId
              ? {
                  ...r,
                  isDeleted: true,
                  isDeletedForEveryone: true,
                  message: "This message was deleted",
                  messageDetails: null,
                }
              : r
          )
        );
      }
    };

    sock.on("thread-reply-received", handleReplyReceived);
    sock.on("thread-reply-updated", handleReplyUpdated);
    sock.on("thread-reply-deleted", handleReplyDeleted);
    sock.on("message-deleted", handleMessageDeleted);

    return () => {
      sock.off("thread-reply-received", handleReplyReceived);
      sock.off("thread-reply-updated", handleReplyUpdated);
      sock.off("thread-reply-deleted", handleReplyDeleted);
      sock.off("message-deleted", handleMessageDeleted);
    };
  }, [socket, socketStatus, socketReconnectKey, parentId, mergeReplies, onParentUpdated]);

  const handleSendReply = async (e) => {
    e?.preventDefault();
    if (sending || !parentId) return;
    const trimmed = replyText.replace(/^[\s\u200B\u200C\u200D\uFEFF]+|[\s\u200B\u200C\u200D\uFEFF]+$/g, "");
    const hasText = trimmed.replace(/[\s\u200B\u200C\u200D\uFEFF]/g, "").length > 0;
    if (!hasText && !selectedFile) return;

    setSending(true);
    try {
      let res;
      if (selectedFile) {
        const formData = new FormData();
        formData.append("files", selectedFile);
        if (trimmed) formData.append("text", trimmed);
        res = await axios.post(`${threadsRoute}/${parentId}/reply`, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      } else {
        res = await axios.post(`${threadsRoute}/${parentId}/reply`, {
          text: trimmed,
        });
      }

      if (res.data?.status && res.data?.reply) {
        setReplies((prev) => mergeReplies(prev, [res.data.reply], false));
        if (res.data.parentUpdate) {
          onParentUpdated?.(res.data.parentUpdate);
        }
        setReplyText("");
        if (replyTextareaRef.current) {
          replyTextareaRef.current.style.height = "auto";
        }
        setSelectedFile(null);
        setTimeout(() => {
          bottomRef.current?.scrollIntoView({ behavior: "smooth" });
        }, 50);
      }
    } catch (err) {
      setError(err?.response?.data?.msg || "Failed to send thread reply");
    } finally {
      setSending(false);
    }
  };

  const handleSaveEdit = async (replyId) => {
    const trimmed = editValue.trim();
    if (!trimmed) return;
    try {
      const res = await axios.put(`${threadsRoute}/reply/${replyId}`, {
        text: trimmed,
      });
      if (res.data?.status) {
        setReplies((prev) =>
          prev.map((r) =>
            String(r.id || r.Id) === String(replyId)
              ? { ...r, message: res.data.message, editedAt: res.data.editedAt }
              : r
          )
        );
        setEditingId(null);
        setEditValue("");
      }
    } catch (err) {
      setError(err?.response?.data?.msg || "Failed to update reply");
    }
  };

  const handleDeleteReply = async (scope) => {
    const target = deleteTarget;
    const replyId = String(target?.id || target?.Id || "");
    if (!replyId || isDeleting) return;
    setIsDeleting(true);
    try {
      await axios.delete(deleteMessageRoute(replyId), { data: { scope } });
      if (scope === "me") {
        setReplies((prev) =>
          prev.filter((r) => String(r.id || r.Id || "") !== replyId)
        );
      } else {
        setReplies((prev) =>
          prev.map((r) =>
            String(r.id || r.Id || "") === replyId
              ? {
                  ...r,
                  isDeleted: true,
                  isDeletedForEveryone: true,
                  message: "This message was deleted",
                  messageDetails: null,
                }
              : r
          )
        );
      }
      setDeleteTarget(null);
    } catch (err) {
      setError(err?.response?.data?.msg || "Failed to delete reply");
    } finally {
      setIsDeleting(false);
    }
  };

  const parentSenderName =
    parent?.sender?.username ||
    (parent?.fromSelf ? userDetails?.username : currentChat?.username) ||
    "User";
  const parentSenderAvatar =
    parent?.sender?.profilePicture ||
    (parent?.fromSelf ? userDetails?.profilePicture : currentChat?.profilePicture) ||
    "";

  const sendThreadFileFromDialog = async (file, { onProgress, signal } = {}) => {
    const uploaded = await uploadFileDirectToSpaces(file, {
      conversationType: "thread",
      conversationId: parentId,
      onProgress,
      signal,
    });
    const res = await axios.post(
      `${threadsRoute}/${parentId}/reply`,
      {
        uploadedKey: uploaded?.key,
        uploadId: uploaded?.uploadId,
      },
      { signal }
    );
    if (res.data?.status && res.data?.reply) {
      setReplies((prev) => mergeReplies(prev, [res.data.reply], false));
      if (res.data.parentUpdate) {
        onParentUpdated?.(res.data.parentUpdate);
      }
      setTimeout(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 50);
    }
  };

  const sendThreadCaptionFromDialog = async (captionText) => {
    const res = await axios.post(`${threadsRoute}/${parentId}/reply`, {
      text: captionText,
    });
    if (res.data?.status && res.data?.reply) {
      setReplies((prev) => mergeReplies(prev, [res.data.reply], false));
      if (res.data.parentUpdate) {
        onParentUpdated?.(res.data.parentUpdate);
      }
      setTimeout(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 50);
    }
  };

  return (
    <aside
      onDragEnter={(e) => {
        if (!e.dataTransfer?.types?.includes("Files")) return;
        e.preventDefault();
        dragCounterRef.current += 1;
        setIsDraggingFiles(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer?.types?.includes("Files")) return;
        e.preventDefault();
      }}
      onDragLeave={() => {
        dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
        if (dragCounterRef.current === 0) setIsDraggingFiles(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragCounterRef.current = 0;
        setIsDraggingFiles(false);
        const dropped = Array.from(e.dataTransfer?.files || []);
        if (dropped.length > 0) setPendingUploadFiles(dropped);
      }}
      className="relative fixed inset-0 z-30 md:static md:w-[380px] lg:w-[420px] shrink-0 flex flex-col bg-rq-sidebar border-l border-rq-line h-full"
    >
      {isDraggingFiles && (
        <div className="absolute inset-0 z-40 bg-rq-panel/90 border-2 border-dashed border-rq-accent flex items-center justify-center pointer-events-none">
          <p className="text-sm font-semibold text-rq-accent">Drop files to send</p>
        </div>
      )}
      <div className="h-16 px-4 flex items-center justify-between border-b border-rq-line bg-rq-panel shrink-0">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-rq-text flex items-center gap-2">
            <MessageSquareText size={16} className="text-rq-accent shrink-0" />
            <span>Thread</span>
          </h3>
          <p className="text-xs text-rq-muted truncate">
            {currentChat?.isGroupChat
              ? currentChat.chatName
              : currentChat?.isChannel
              ? `#${currentChat.name}`
              : currentChat?.username || "Conversation"}
          </p>
        </div>
        <IconButton icon={X} label="Close thread" onClick={onClose} />
      </div>

      <div
        ref={listRef}
        onScroll={(e) => {
          if (e.currentTarget.scrollTop < 120 && hasMore && !loadingMore && !loading) {
            loadThread({ before: nextCursor, appendOlder: true });
          }
        }}
        className="flex-1 min-h-0 overflow-y-auto rq-scroll px-4 py-3 space-y-3"
      >
        {/* Parent Message */}
        <div className="rounded-xl border border-rq-line bg-rq-panel p-3">
          <div className="flex items-start gap-2.5">
            {(() => {
              const pId = parent?.fromSelf
                ? userDetails?._id
                : parent?.sender?.id || parent?.sender?._id || "";
              const pCanOpen = isResolvableProfile(pId, parentSenderName);
              const openParent = (e) => {
                e?.stopPropagation?.();
                openUserProfile({
                  id: pId,
                  name: parentSenderName,
                  avatar: parentSenderAvatar,
                });
              };
              return pCanOpen ? (
                <button
                  type="button"
                  onClick={openParent}
                  aria-label={`View profile of ${parentSenderName}`}
                  className="rounded-full cursor-pointer hover:ring-2 hover:ring-rq-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent transition shrink-0"
                >
                  <Avatar src={parentSenderAvatar} name={parentSenderName} size={32} />
                </button>
              ) : (
                <Avatar src={parentSenderAvatar} name={parentSenderName} size={32} />
              );
            })()}
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2 mb-0.5">
                {(() => {
                  const pId = parent?.fromSelf
                    ? userDetails?._id
                    : parent?.sender?.id || parent?.sender?._id || "";
                  const pCanOpen = isResolvableProfile(pId, parentSenderName);
                  return pCanOpen ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openUserProfile({
                          id: pId,
                          name: parentSenderName,
                          avatar: parentSenderAvatar,
                        });
                      }}
                      aria-label={`View profile of ${parentSenderName}`}
                      className="text-xs font-semibold text-rq-text cursor-pointer hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent rounded"
                    >
                      {parentSenderName}
                    </button>
                  ) : (
                    <span className="text-xs font-semibold text-rq-text">
                      {parentSenderName}
                    </span>
                  );
                })()}
                <span className="text-[11px] text-rq-faint">
                  {formatTime(parent?.date)}
                </span>
              </div>
              {renderReplyContent(parent, parentId)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-rq-muted">
          <span className="font-medium">
            {replies.filter((r) => !r.isDeleted).length}{" "}
            {replies.filter((r) => !r.isDeleted).length === 1 ? "reply" : "replies"}
          </span>
          <div className="h-px flex-1 bg-rq-line" />
        </div>

        {hasMore && (
          <div className="flex justify-center">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => loadThread({ before: nextCursor, appendOlder: true })}
              className="text-xs text-rq-accent hover:underline px-3 py-1 rounded-full bg-rq-elevated border border-rq-line"
            >
              {loadingMore ? "Loading..." : "Load earlier replies"}
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Spinner size={20} />
          </div>
        ) : error ? (
          <div className="rounded-lg border border-red-500/30 bg-rq-elevated p-3 text-xs text-red-400">
            {error}
          </div>
        ) : replies.length === 0 ? (
          <EmptyState
            icon={MessageSquareText}
            title="No replies yet"
            hint="Start the thread by replying below"
          />
        ) : (
          <div className="space-y-2.5">
            {replies.map((r) => {
              const rid = String(r.id || r.Id || "");
              const rName = r.sender?.username || (r.fromSelf ? userDetails?.username : "User");
              const rAvatar =
                r.sender?.profilePicture || (r.fromSelf ? userDetails?.profilePicture : "");
              const isEditing = editingId === rid;

              const rSenderId = r.fromSelf
                ? userDetails?._id
                : r.sender?.id || r.sender?._id || "";
              const rCanOpen = isResolvableProfile(rSenderId, rName);
              const openReplyUser = (e) => {
                e?.stopPropagation?.();
                openUserProfile({
                  id: rSenderId,
                  name: rName,
                  avatar: rAvatar,
                });
              };

              return (
                <div
                  key={rid}
                  className="group rounded-lg p-2 hover:bg-rq-hover transition flex items-start gap-2.5"
                >
                  {rCanOpen ? (
                    <button
                      type="button"
                      onClick={openReplyUser}
                      aria-label={`View profile of ${rName}`}
                      className="mt-0.5 rounded-full cursor-pointer hover:ring-2 hover:ring-rq-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent transition shrink-0"
                    >
                      <Avatar src={rAvatar} name={rName} size={28} />
                    </button>
                  ) : (
                    <Avatar src={rAvatar} name={rName} size={28} className="mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-baseline gap-2 min-w-0">
                        {rCanOpen ? (
                          <button
                            type="button"
                            onClick={openReplyUser}
                            aria-label={`View profile of ${rName}`}
                            className={`text-xs font-semibold truncate cursor-pointer hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent rounded ${
                              r.fromSelf ? "text-rq-accent" : "text-rq-text"
                            }`}
                          >
                            {rName}
                          </button>
                        ) : (
                          <span
                            className={`text-xs font-semibold truncate ${
                              r.fromSelf ? "text-rq-accent" : "text-rq-text"
                            }`}
                          >
                            {rName}
                          </span>
                        )}
                        <span className="text-[10px] text-rq-faint shrink-0">
                          {formatTime(r.date)}
                        </span>
                        {r.editedAt && !r.isDeleted && (
                          <span className="text-[10px] text-rq-faint">(edited)</span>
                        )}
                      </div>

                      {!isEditing && (
                        <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 transition">
                          {r.fromSelf && !r.isDeleted && !String(r.message || "").startsWith("http") && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(rid);
                                setEditValue(r.message || "");
                              }}
                              className="p-1 rounded text-rq-muted hover:text-rq-text hover:bg-rq-elevated"
                              title="Edit reply"
                            >
                              <Pencil size={12} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(r)}
                            className="p-1 rounded text-rq-muted hover:text-red-500 hover:bg-rq-elevated"
                            title="Delete reply"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      )}
                    </div>

                    {isEditing ? (
                      <div className="mt-1 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleSaveEdit(rid);
                            if (e.key === "Escape") setEditingId(null);
                          }}
                          className="h-8 flex-1 rounded-md bg-rq-elevated border border-rq-line px-2.5 text-xs text-rq-text focus:border-rq-accent focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(rid)}
                          className="p-1.5 rounded-md bg-rq-accent text-white"
                          title="Save"
                        >
                          <Check size={12} />
                        </button>
                      </div>
                    ) : (
                      renderReplyContent(r, rid)
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Reply Composer */}
      <form
        onSubmit={handleSendReply}
        className="p-3 border-t border-rq-line bg-rq-panel shrink-0 space-y-2"
      >
        {selectedFile && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-rq-elevated border border-rq-line px-2.5 py-1.5 text-xs">
            <span className="truncate text-rq-text">{selectedFile.name}</span>
            <button
              type="button"
              onClick={() => setSelectedFile(null)}
              className="text-rq-muted hover:text-rq-text"
            >
              <X size={13} />
            </button>
          </div>
        )}
        <div className="flex items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              const picked = Array.from(e.target.files || []);
              if (picked.length > 0) setPendingUploadFiles(picked);
              e.target.value = "";
            }}
          />
          <IconButton
            icon={Paperclip}
            label="Attach file to reply"
            onClick={() => fileInputRef.current?.click()}
            disabled={sending}
          />
          <textarea
            ref={replyTextareaRef}
            rows={1}
            value={replyText}
            onChange={(e) => {
              setReplyText(e.target.value);
              const el = e.target;
              el.style.height = "auto";
              el.style.height = `${Math.min(el.scrollHeight, 176)}px`;
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent?.isComposing || e.keyCode === 229) return;
              if (e.ctrlKey || e.metaKey) {
                const lower = String(e.key || "").toLowerCase();
                const marker =
                  lower === "b" ? "*" : lower === "i" ? "_" : lower === "u" ? "++" : null;
                if (marker) {
                  e.preventDefault();
                  applyFormatShortcut(e.currentTarget, marker, setReplyText);
                  return;
                }
              }
              const isTouchDevice =
                typeof window !== "undefined" &&
                ("ontouchstart" in window || navigator.maxTouchPoints > 0);
              if (e.key === "Enter" && !e.shiftKey && !isTouchDevice) {
                e.preventDefault();
                handleSendReply(e);
              }
            }}
            onPaste={(e) => {
              const pastedFiles = getPastedFiles(e.clipboardData);
              if (pastedFiles.length === 0) return;
              if (hasNonEmptyPlainText(e.clipboardData)) return;
              e.preventDefault();
              const initialCaption = replyText;
              if (initialCaption) {
                setReplyText("");
                if (e.currentTarget) {
                  e.currentTarget.style.height = "auto";
                }
              }
              setPendingUploadFiles(
                Object.assign(pastedFiles, { initialCaption })
              );
            }}
            placeholder="Reply in thread..."
            disabled={sending}
            style={{ maxHeight: "176px" }}
            className="flex-1 rounded-lg bg-rq-elevated border border-rq-line px-3 py-2 text-sm text-rq-text placeholder:text-rq-faint resize-none overflow-y-auto rq-scroll focus:border-rq-accent focus:outline-none leading-relaxed"
          />
          <button
            type="submit"
            disabled={sending || (!replyText.replace(/[\s\u200B\u200C\u200D\uFEFF]/g, "").length && !selectedFile)}
            className="h-10 w-10 rounded-lg bg-rq-accent text-white flex items-center justify-center disabled:opacity-50 transition shrink-0"
            aria-label="Send reply"
          >
            {sending ? <Spinner size={16} /> : <Send size={16} />}
          </button>
        </div>
      </form>

      <FileSendDialog
        open={pendingUploadFiles.length > 0}
        files={pendingUploadFiles}
        conversationName="thread"
        onClose={() => setPendingUploadFiles([])}
        onSendFile={sendThreadFileFromDialog}
        onSendCaption={sendThreadCaptionFromDialog}
      />

      <DeleteMessageDialog
        open={Boolean(deleteTarget)}
        canDeleteForEveryone={Boolean(
          deleteTarget?.fromSelf &&
            !(deleteTarget?.isDeletedForEveryone || deleteTarget?.isDeleted) &&
            deleteTarget?.date &&
            Date.now() - new Date(deleteTarget.date).getTime() <= 48 * 60 * 60 * 1000
        )}
        loading={isDeleting}
        onConfirm={handleDeleteReply}
        onClose={() => setDeleteTarget(null)}
      />
    </aside>
  );
}
