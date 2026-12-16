import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Shield } from "lucide-react";
import { ModalShell, Avatar } from "../ui";
import ProfileDetails from "./ProfileDetails";
import StatusEditor from "./StatusEditor";
import AvatarUpload from "./AvatarUpload";
import { loadStatus, PRESENCE_OPTIONS } from "../../utilis/userStatus";
import { cleanValue, fullName, jobRole } from "../../utilis/format";

export default function ProfilePanel({ open, onClose, user }) {
  const navigate = useNavigate();
  const [status, setStatus] = useState(null);
  const [draft, setDraft] = useState({
    presence: "online",
    emoji: "💬",
    text: "",
  });

  const refreshStatus = useCallback(() => {
    const local = loadStatus(user?._id);
    const loaded = local || (user?.presence || user?.customStatus?.text
      ? {
          presence: user.presence || "online",
          emoji: user.customStatus?.emoji || "💬",
          text: user.customStatus?.text || "",
          clearAfter: user.customStatus?.clearAfter || "never",
          clearAt: user.customStatus?.clearAt || null,
        }
      : null);
    setStatus(loaded);
    setDraft({
      presence: loaded?.presence || "online",
      emoji: loaded?.emoji || "💬",
      text: loaded?.text || "",
    });
  }, [user?._id, user?.presence, user?.customStatus]);

  useEffect(() => {
    if (open) {
      refreshStatus();
    }
  }, [open, refreshStatus]);

  useEffect(() => {
    const handleStatusChange = () => refreshStatus();
    window.addEventListener("rq-status-changed", handleStatusChange);
    return () =>
      window.removeEventListener("rq-status-changed", handleStatusChange);
  }, [refreshStatus]);

  if (!user) return null;

  const displayName = fullName(user) || "User";
  const roleTitle = jobRole(user);
  const department = cleanValue(user.department);
  const employeeId = cleanValue(user.employeeId);
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  const canOpenAdminPanel =
    user.role === "admin" ||
    user.appRole === "admin" ||
    user.appRole === "super_admin" ||
    user.globalRole === "super_admin" ||
    perms.includes("*") ||
    perms.includes("chat:users:view");
  const isAdmin = canOpenAdminPanel;

  const draftPresence =
    PRESENCE_OPTIONS.find((opt) => opt.key === draft?.presence) ||
    PRESENCE_OPTIONS[0];

  const previewText = draft?.text
    ? [draft.emoji, draft.text].filter(Boolean).join(" ")
    : "No status set";

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="My profile"
      width="max-w-4xl"
    >
      <div className="grid gap-6 md:grid-cols-5">
        <div className="md:col-span-2 space-y-4 rq-fade-in">
          <div className="rounded-2xl border border-rq-line bg-rq-elevated overflow-hidden">
            <div className="h-20 bg-rq-accent-soft" />
            <div className="px-5 pb-5">
              <AvatarUpload
                user={user}
                displayName={displayName}
                dotColor={draftPresence.color}
              />
              <div className="mt-3 space-y-1">
                <h3 className="text-xl font-semibold text-rq-text break-words">
                  {displayName}
                </h3>
                {([roleTitle, department].filter(Boolean).join(" · ")) && (
                  <p className="text-sm text-rq-muted break-words">
                    {[roleTitle, department].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
              {(employeeId || roleTitle || isAdmin) && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {employeeId && (
                    <span className="inline-flex items-center rounded-full border border-rq-line bg-rq-panel px-2.5 py-0.5 text-xs font-medium text-rq-muted">
                      {employeeId}
                    </span>
                  )}
                  {roleTitle && (
                    <span className="inline-flex items-center rounded-full border border-rq-line bg-rq-panel px-2.5 py-0.5 text-xs font-medium text-rq-muted">
                      {roleTitle}
                    </span>
                  )}
                  {isAdmin && (
                    <span className="inline-flex items-center rounded-full bg-rq-accent-soft px-2.5 py-0.5 text-xs font-medium text-rq-accent">
                      Admin
                    </span>
                  )}
                </div>
              )}
              {canOpenAdminPanel && (
                <button
                  type="button"
                  onClick={() => {
                    onClose?.();
                    navigate("/admin-panel");
                  }}
                  className="mt-4 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-rq-accent text-white px-3.5 py-2 text-sm font-medium hover:opacity-90 transition"
                >
                  <Shield size={16} />
                  <span>Admin panel</span>
                </button>
              )}
            </div>
          </div>

          <ProfileDetails user={user} />
        </div>

        <div className="md:col-span-3 rq-fade-in">
          <div className="rounded-2xl border border-rq-line bg-rq-elevated p-5 space-y-5">
            <div>
              <h4 className="text-sm font-semibold text-rq-text mb-3">
                Your status
              </h4>
              <div className="rounded-xl border border-rq-line bg-rq-panel p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    src={user.profilePicture}
                    name={displayName}
                    size={40}
                    online={true}
                    dotColor={draftPresence.color}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-rq-text break-words">
                      {displayName}
                    </p>
                    <p className="text-xs text-rq-muted break-words">
                      {previewText}
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 shrink-0 rounded-full border border-rq-line bg-rq-elevated px-2.5 py-1 text-xs font-medium text-rq-text">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: draftPresence.color }}
                  />
                  <span>{draftPresence.label}</span>
                </span>
              </div>
            </div>

            <StatusEditor
              userId={user._id}
              initial={status}
              onDraftChange={setDraft}
              onSaved={(next) => setStatus(next)}
            />
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
