import React, { useEffect, useRef, useState } from "react";
import { X, Copy, Check, MessageSquare, Phone, Video } from "lucide-react";
import {
  fetchChatUserProfile,
  getCachedChatUserProfile,
} from "../api/chatUsers";
import { Avatar, IconButton } from "./ui";

export default function UserProfileModal({
  open = false,
  initialUser = null,
  currentUserId = "",
  isAnyCallActive = false,
  onClose,
  onMessage,
  onVoiceCall,
  onVideoCall,
}) {
  const targetId = String(initialUser?.id || "").trim();
  const isSelf = Boolean(
    targetId && currentUserId && targetId === String(currentUserId)
  );

  const [profile, setProfile] = useState(initialUser);
  const [loading, setLoading] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const modalRef = useRef(null);

  useEffect(() => {
    if (!open || !targetId) return undefined;
    setCopiedEmail(false);
    setLightboxOpen(false);

    const cached = getCachedChatUserProfile(targetId);
    if (cached) {
      setProfile({ ...initialUser, ...cached });
      setLoading(false);
      return undefined;
    }

    setProfile(initialUser);
    setLoading(true);
    let cancelled = false;
    fetchChatUserProfile(targetId)
      .then((fresh) => {
        if (cancelled) return;
        if (fresh) {
          setProfile((prev) => ({ ...prev, ...fresh }));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, targetId, initialUser]);

  useEffect(() => {
    if (!open) return undefined;
    const prevFocused = document.activeElement;
    const timer = setTimeout(() => {
      const firstBtn = modalRef.current?.querySelector?.(
        'button, [href], [tabindex]:not([tabindex="-1"])'
      );
      firstBtn?.focus?.();
    }, 10);

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (lightboxOpen) {
          setLightboxOpen(false);
        } else {
          onClose?.();
        }
        return;
      }
      if (e.key === "Tab" && modalRef.current) {
        const focusables = Array.from(
          modalRef.current.querySelectorAll(
            'button:not(:disabled), [href], input:not(:disabled), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
      prevFocused?.focus?.();
    };
  }, [open, lightboxOpen, onClose]);

  if (!open || !profile) return null;

  const displayName = String(profile.name || "User");
  const avatar = String(profile.avatar || "");
  const role = String(profile.role || "");
  const subParts = [profile.designation, profile.department]
    .map((s) => String(s || "").trim())
    .filter(Boolean);
  const uniqueSub = Array.from(new Set(subParts)).join(" · ");
  const email = String(profile.email || "");

  const handleCopyEmail = async () => {
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const targetUserObj = {
    _id: targetId,
    username: displayName,
    profilePicture: avatar,
    roleName: role,
    designation: profile.designation || "",
    department: profile.department || "",
    email,
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4 rq-fade-in"
      onClick={() => onClose?.()}
      role="dialog"
      aria-modal="true"
      aria-label={`Profile of ${displayName}`}
    >
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[420px] rounded-2xl border border-rq-line bg-rq-panel shadow-2xl overflow-hidden"
      >
        {/* Top gradient banner */}
        <div className="relative h-24 bg-gradient-to-r from-rq-accent/30 via-rq-accent/15 to-rq-elevated">
          <IconButton
            icon={X}
            label="Close profile"
            onClick={() => onClose?.()}
            className="absolute top-3 right-3 bg-rq-panel/80 hover:bg-rq-panel"
          />
        </div>

        {/* Avatar + identity */}
        <div className="px-6 pb-6 -mt-12 flex flex-col items-center text-center">
          <button
            type="button"
            disabled={!avatar}
            onClick={() => avatar && setLightboxOpen(true)}
            className={`rounded-full ring-4 ring-rq-panel transition ${
              avatar
                ? "cursor-pointer hover:ring-rq-accent focus-visible:outline-none focus-visible:ring-rq-accent"
                : "cursor-default"
            }`}
            aria-label={avatar ? `Enlarge photo of ${displayName}` : displayName}
          >
            <Avatar src={avatar} name={displayName} size={96} />
          </button>

          <h2 className="mt-3 text-[20px] font-bold text-rq-text leading-snug">
            {displayName}
          </h2>

          {role ? (
            <span className="mt-1.5 inline-flex items-center rounded-full bg-rq-accent-soft px-3 py-0.5 text-xs font-semibold text-rq-accent">
              {role}
            </span>
          ) : loading ? (
            <div className="mt-2 h-5 w-24 rounded-full bg-rq-elevated animate-pulse" />
          ) : null}

          {uniqueSub ? (
            <p className="mt-1.5 text-xs text-rq-muted">{uniqueSub}</p>
          ) : loading ? (
            <div className="mt-2 h-3.5 w-36 rounded bg-rq-elevated animate-pulse" />
          ) : null}

          {email ? (
            <div className="mt-4 w-full flex items-center justify-between gap-2 rounded-xl border border-rq-line bg-rq-elevated px-3.5 py-2.5 text-left">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-rq-faint">
                  Email
                </p>
                <p className="text-xs font-medium text-rq-text truncate">
                  {email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyEmail}
                title="Copy"
                aria-label="Copy email"
                className="p-1.5 rounded-lg text-rq-muted hover:text-rq-text hover:bg-rq-hover transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent"
              >
                {copiedEmail ? (
                  <Check size={15} className="text-emerald-500" />
                ) : (
                  <Copy size={15} />
                )}
              </button>
            </div>
          ) : loading ? (
            <div className="mt-4 h-12 w-full rounded-xl bg-rq-elevated animate-pulse" />
          ) : null}

          {!isSelf && (
            <div className="mt-5 w-full grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onClose?.();
                  onMessage?.(targetUserObj);
                }}
                className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-rq-line bg-rq-elevated py-2.5 px-2 text-xs font-semibold text-rq-text hover:bg-rq-hover transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent"
              >
                <MessageSquare size={18} className="text-rq-accent" />
                <span>Message</span>
              </button>

              <button
                type="button"
                disabled={isAnyCallActive}
                title={isAnyCallActive ? "End current call first" : "Voice call"}
                onClick={() => {
                  onClose?.();
                  onVoiceCall?.(targetUserObj);
                }}
                className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-rq-line bg-rq-elevated py-2.5 px-2 text-xs font-semibold text-rq-text hover:bg-rq-hover disabled:opacity-45 disabled:cursor-not-allowed transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent"
              >
                <Phone size={18} className="text-rq-accent" />
                <span>Voice call</span>
              </button>

              <button
                type="button"
                disabled={isAnyCallActive}
                title={isAnyCallActive ? "End current call first" : "Video call"}
                onClick={() => {
                  onClose?.();
                  onVideoCall?.(targetUserObj);
                }}
                className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-rq-line bg-rq-elevated py-2.5 px-2 text-xs font-semibold text-rq-text hover:bg-rq-hover disabled:opacity-45 disabled:cursor-not-allowed transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent"
              >
                <Video size={18} className="text-rq-accent" />
                <span>Video call</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {lightboxOpen && avatar && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4"
          onClick={(e) => {
            e.stopPropagation();
            setLightboxOpen(false);
          }}
        >
          <img
            src={avatar}
            alt={displayName}
            className="max-h-[85vh] max-w-[90vw] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
