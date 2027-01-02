import React, { useState, useEffect, useRef, Suspense } from "react";
import lazyWithRetry from "../utilis/lazyWithRetry";
import { applyFormatShortcut, stripRichText } from "../utilis/richText";
import { getPastedFiles, hasNonEmptyPlainText } from "../utilis/clipboardFiles";
import { Paperclip, Smile, Mic, Send, FileText, Image, X, MessageSquarePlus } from "lucide-react";
import { IconButton, Spinner } from "./ui";
import { FeedbackModal } from "./FeedbackModal";
import { UPLOAD_ACCEPT_ATTR } from "./chat/FileSendDialog";

const EmojiPicker = lazyWithRetry(() => import("emoji-picker-react"));
const VoiceRecorder = lazyWithRetry(() => import("./VoiceRecorder"));

const ChatInput = ({
  currentChat,
  handleSendMsg,
  handleSendFile,
  handleAudioFile,
  handleChannelMsg,
  handleChannelFile,
  handleChannelAudio,
  isSending = false,
  isUploadingFile = false,
  replyingTo = null,
  onCancelReply,
  onTypingStart,
  onTypingStop,
  onFilesSelected,
  onFeedbackSent,
}) => {
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [msg, setMsg] = useState("");
  const [modal, setModal] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [handleMic, setHandleMic] = useState(false);
  const [audioUrl, setAudioUrl] = useState(null);
  const [, setGrpMsgs] = useState("");
  const inputRef = useRef(null);
  const modalRef = useRef(null);
  const attachButtonRef = useRef(null);
  const emojiPickerRef = useRef(null);
  const emojiButtonRef = useRef(null);
  const typingActiveRef = useRef(false);
  const lastTypingEmitRef = useRef(0);
  const typingStopTimerRef = useRef(null);

  const stopTypingNow = React.useCallback(() => {
    if (typingStopTimerRef.current) {
      clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    if (typingActiveRef.current) {
      typingActiveRef.current = false;
      onTypingStop?.();
    }
  }, [onTypingStop]);

  useEffect(() => {
    return () => {
      stopTypingNow();
    };
  }, [currentChat?._id, stopTypingNow]);

  useEffect(() => {
    if (replyingTo) {
      inputRef.current?.focus();
    }
  }, [replyingTo]);

  useEffect(() => {
    if (!replyingTo) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onCancelReply?.();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [replyingTo, onCancelReply]);

  const handleFileChange = (event) => {
    event.preventDefault();
    const picked = Array.from(event.target.files || []);
    if (picked.length > 0) {
      setModal(false);
      onFilesSelected?.(picked);
    }
    event.target.value = "";
  };

  const handleEmojiPickerHideShow = () => {
    setShowEmojiPicker((prev) => {
      const next = !prev;
      if (next) setModal(false);
      return next;
    });
  };

  const handleEmojiClick = (event, emoji) => {
    setMsg((prevMsg) => prevMsg + event.emoji);
  };

 // Message handling logic based on current chat type
const cleanMessageText = (val) =>
  String(val || "").replace(/^[\s\u200B\u200C\u200D\uFEFF]+|[\s\u200B\u200C\u200D\uFEFF]+$/g, "");

const hasVisibleMessageText = (val) =>
  String(val || "").replace(/[\s\u200B\u200C\u200D\uFEFF]/g, "").length > 0;

  const sendChat = (event) => {
    event?.preventDefault();
    const trimmed = cleanMessageText(msg);
    if (!hasVisibleMessageText(trimmed)) return;

    if (currentChat.isGroupChat) {
      handleSendMsg(trimmed);
    } else if (currentChat.isChannel) {
      handleChannelMsg(trimmed);
    } else {
      handleSendMsg(trimmed);
    }
    stopTypingNow();
    setMsg("");
    if (inputRef.current) {
      inputRef.current.style.height = "auto";
    }
    setShowEmojiPicker(false);
  };

  useEffect(() => {
    if (!modal) return;
    const handleOutside = (event) => {
      if (
        modalRef.current?.contains(event.target) ||
        attachButtonRef.current?.contains(event.target)
      ) {
        return;
      }
      setModal(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setModal(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [modal]);

  useEffect(() => {
    if (!showEmojiPicker) return;
    const handleOutside = (event) => {
      if (
        emojiPickerRef.current?.contains(event.target) ||
        emojiButtonRef.current?.contains(event.target)
      ) {
        return;
      }
      setShowEmojiPicker(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setShowEmojiPicker(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showEmojiPicker]);
  // const audioFile = () => {
  //   if (audioUrl) {
  //     handleAudioFile(audioUrl);
  //   }
  //   setAudioUrl("");
  //   closeRecordModel();
  // };

  const audioFile = async () => {
    if (!audioUrl) return;
    let ok = false;
    if (currentChat.isGroupChat) {
      ok = await handleAudioFile(audioUrl);
    } else if (currentChat.isChannel) {
      ok = await handleChannelAudio(audioUrl);
    } else {
      ok = await handleAudioFile(audioUrl);
    }
    if (ok !== false) {
      setAudioUrl("");
      closeRecordModel();
    }
  };
  const closeRecordModel = () => {
    setHandleMic(false);
  };

  const addAudioElement = (blobURL) => {
    setAudioUrl(blobURL);
  };

  const isDark =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark");

  const placeholderText = currentChat?.isChannel
    ? `Message #${currentChat.name}`
    : currentChat?.isGroupChat
    ? `Message ${currentChat.chatName}`
    : `Message ${currentChat?.username || ""}`;

  return (
    <div className="mx-5 mb-5 rounded-2xl border border-rq-line bg-rq-elevated focus-within:border-rq-accent focus-within:ring-2 focus-within:ring-[#0F766E]/15 dark:focus-within:ring-0 transition relative">
      {showEmojiPicker && (
        <div
          ref={emojiPickerRef}
          className="absolute bottom-full left-0 mb-2 z-50 shadow-xl rounded-xl overflow-hidden"
        >
          <Suspense fallback={<div className="p-4 bg-rq-elevated"><Spinner size={18} /></div>}>
            <EmojiPicker
              onEmojiClick={handleEmojiClick}
              theme={isDark ? "dark" : "light"}
            />
          </Suspense>
        </div>
      )}

      {replyingTo && (
        <div className="mx-3 mt-2.5 px-3 py-2 rounded-xl bg-rq-panel border border-rq-line border-l-4 border-l-rq-accent flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {replyingTo.type === "image" && replyingTo.thumbnailUrl && (
              <img
                src={replyingTo.thumbnailUrl}
                alt=""
                className="h-9 w-9 rounded-md object-cover shrink-0 border border-rq-line"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-rq-accent truncate">
                {replyingTo.senderName || "User"}
              </p>
              <p className="text-xs text-rq-muted truncate">
                {stripRichText(replyingTo.snippet || "Message")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            aria-label="Cancel reply"
            className="p-1 rounded-lg text-rq-muted hover:text-rq-text hover:bg-rq-hover transition shrink-0"
          >
            <X size={15} />
          </button>
        </div>
      )}

      <form onSubmit={sendChat}>
        <textarea
          ref={inputRef}
          rows={1}
          placeholder={placeholderText}
          value={msg}
          onChange={(e) => {
            const nextVal = e.target.value;
            setMsg(nextVal);
            setGrpMsgs(nextVal);
            const el = e.target;
            el.style.height = "auto";
            el.style.height = `${Math.min(el.scrollHeight, 176)}px`;
            if (hasVisibleMessageText(nextVal)) {
              const now = Date.now();
              if (!typingActiveRef.current || now - lastTypingEmitRef.current >= 2500) {
                typingActiveRef.current = true;
                lastTypingEmitRef.current = now;
                onTypingStart?.();
              }
              if (typingStopTimerRef.current) {
                clearTimeout(typingStopTimerRef.current);
              }
              typingStopTimerRef.current = setTimeout(() => {
                stopTypingNow();
              }, 3000);
            } else {
              stopTypingNow();
            }
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent?.isComposing || e.keyCode === 229) return;
            if (e.ctrlKey || e.metaKey) {
              const lower = String(e.key || "").toLowerCase();
              const marker =
                lower === "b" ? "*" : lower === "i" ? "_" : lower === "u" ? "++" : null;
              if (marker) {
                e.preventDefault();
                applyFormatShortcut(e.currentTarget, marker, (nextVal) => {
                  setMsg(nextVal);
                  setGrpMsgs(nextVal);
                });
                return;
              }
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              sendChat(e);
            }
          }}
          onPaste={(e) => {
            const pastedFiles = getPastedFiles(e.clipboardData);
            if (pastedFiles.length === 0) return;
            if (hasNonEmptyPlainText(e.clipboardData)) return;
            e.preventDefault();
            const initialCaption = msg;
            if (initialCaption) {
              stopTypingNow();
              setMsg("");
              setGrpMsgs("");
              if (e.currentTarget) {
                e.currentTarget.style.height = "auto";
              }
            }
            onFilesSelected?.(
              Object.assign(pastedFiles, { initialCaption })
            );
          }}
          onBlur={stopTypingNow}
          style={{ maxHeight: "176px" }}
          className="w-full bg-transparent text-sm text-rq-text placeholder:text-rq-faint px-4 py-3 resize-none overflow-y-auto rq-scroll focus:outline-none leading-relaxed"
        />

        <div className="flex items-center justify-between px-3 pb-2.5 pt-1">
          <div className="flex items-center gap-1">
            <span ref={attachButtonRef} className="inline-flex">
              <IconButton
                icon={Paperclip}
                label="Attach file"
                onClick={() =>
                  setModal((prev) => {
                    const next = !prev;
                    if (next) setShowEmojiPicker(false);
                    return next;
                  })
                }
              />
            </span>
            <span ref={emojiButtonRef} className="inline-flex">
              <IconButton
                icon={Smile}
                label="Emoji"
                active={showEmojiPicker}
                onClick={handleEmojiPickerHideShow}
              />
            </span>
            <IconButton
              icon={Mic}
              label="Voice message"
              onClick={() => setHandleMic(true)}
            />
          </div>

          <button
            type="submit"
            disabled={!hasVisibleMessageText(msg) || isSending}
            aria-label="Send message"
            className="inline-flex items-center justify-center bg-rq-accent hover:bg-[#115E59] text-white rounded-lg px-3 py-1.5 text-xs font-medium disabled:bg-rq-line disabled:text-rq-faint dark:disabled:bg-rq-accent dark:disabled:text-white dark:disabled:opacity-40 disabled:cursor-not-allowed transition"
          >
            {isSending ? <Spinner size={15} /> : <Send size={15} />}
          </button>
        </div>
      </form>

      {modal && (
        <div
          ref={modalRef}
          className="absolute bottom-full mb-2 left-0 z-50 w-64 rounded-xl border border-rq-line bg-rq-panel shadow-xl p-3 rq-fade-in"
        >
          <div className="mb-2 pb-2 border-b border-rq-line flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-rq-muted">
              Select File
            </span>
          </div>
          <div className="flex flex-col gap-1.5 text-sm">
            <input
              type="file"
              multiple
              id="uploadIcon"
              className="hidden"
              onChange={handleFileChange}
            />
            <label
              htmlFor="uploadIcon"
              className="flex items-center gap-3 rounded-lg px-3 py-2 cursor-pointer text-rq-text hover:bg-rq-hover transition"
            >
              <FileText size={16} className="text-rq-accent" />
              <span>Document / Files</span>
            </label>
            <input
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.webp,.gif"
              id="chatPhotoUpload"
              className="hidden"
              onChange={handleFileChange}
            />
            <label
              htmlFor="chatPhotoUpload"
              className="flex items-center gap-3 rounded-lg px-3 py-2 cursor-pointer text-rq-text hover:bg-rq-hover transition"
            >
              <Image size={16} className="text-rq-accent" />
              <span>Photos (JPG, PNG, WebP)</span>
            </label>
            <div className="my-1 border-t border-rq-line" />
            <button
              type="button"
              onClick={() => {
                setModal(false);
                setFeedbackOpen(true);
              }}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-left bg-rq-accent-soft border-l-4 border-l-rq-accent hover:opacity-90 transition"
            >
              <MessageSquarePlus size={17} className="text-rq-accent shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-rq-accent leading-tight">
                  Send feedback
                </p>
                <p className="text-[11px] text-rq-muted leading-tight mt-0.5">
                  Help us improve Requin Chat
                </p>
              </div>
            </button>
          </div>
        </div>
      )}

      <FeedbackModal
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        conversationType={
          currentChat?.isGroupChat
            ? "group"
            : currentChat?.isChannel
            ? "channel"
            : "dm"
        }
        conversationId={
          currentChat?._id || currentChat?.id || currentChat?.username || ""
        }
        onSubmitted={onFeedbackSent}
      />

      {handleMic && (
        <Suspense fallback={null}>
          <VoiceRecorder
            handleMic={handleMic}
            closeRecordModel={closeRecordModel}
            addAudioElement={addAudioElement}
            audioFile={audioFile}
          />
        </Suspense>
      )}
    </div>
  );
};

export default ChatInput;
