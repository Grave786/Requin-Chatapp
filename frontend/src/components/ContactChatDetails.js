import React from "react";
import { Briefcase, Building2, IdCard, Mail } from "lucide-react";
import { ModalShell, Avatar } from "./ui";
import { cleanValue, fullName, jobRole } from "../utilis/format";
import { getPresenceMeta, formatCustomStatusText } from "../utilis/userStatus";

const ContactChatDetails = ({
  OpenContactDetails,
  closeContactDetails,
  currentChat,
}) => {
  const displayName = fullName(currentChat) || "Unknown User";
  const email = cleanValue(currentChat?.email);
  const about = cleanValue(currentChat?.about);
  const presenceMeta = getPresenceMeta(currentChat?.presence);
  const customStatusText = formatCustomStatusText(currentChat);

  const detailRows = [
    {
      key: "role",
      icon: Briefcase,
      label: "Role",
      value: jobRole(currentChat),
    },
    {
      key: "department",
      icon: Building2,
      label: "Department",
      value: cleanValue(currentChat?.department),
    },
    {
      key: "employeeId",
      icon: IdCard,
      label: "Employee ID",
      value: cleanValue(currentChat?.employeeId),
    },
    {
      key: "email",
      icon: Mail,
      label: "Email",
      value: email,
    },
  ].filter((row) => Boolean(row.value));

  return (
    <ModalShell
      open={Boolean(OpenContactDetails)}
      onClose={closeContactDetails}
      title="Contact Details"
      width="max-w-lg"
    >
      <div className="flex flex-col items-center text-center pb-5 border-b border-rq-line">
        <Avatar
          src={currentChat?.profilePicture}
          name={displayName}
          size={80}
        />
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <h2 className="text-lg font-semibold text-rq-text break-words">
            {displayName}
          </h2>
          {currentChat?.role === "admin" && (
            <span className="bg-rq-accent-soft text-rq-accent text-xs rounded-full px-2 py-0.5 font-medium">
              Admin
            </span>
          )}
        </div>
        {email && (
          <p className="mt-1 text-sm text-rq-muted break-all">{email}</p>
        )}
        <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rq-line bg-rq-elevated px-2.5 py-1 text-xs font-medium text-rq-text">
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: presenceMeta.color }}
            />
            <span>{presenceMeta.label}</span>
          </span>
          {customStatusText && (
            <span className="text-xs text-rq-muted break-words">
              {customStatusText}
            </span>
          )}
        </div>
      </div>

      {detailRows.length > 0 && (
        <div className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-rq-muted mb-2">
            Details
          </h3>
          <div className="rounded-xl border border-rq-line bg-rq-elevated divide-y divide-rq-line">
            {detailRows.map((row) => {
              const Icon = row.icon;
              return (
                <div
                  key={row.key}
                  className="flex items-start gap-3 px-3.5 py-2.5"
                >
                  <Icon size={16} className="text-rq-muted shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] uppercase tracking-wide text-rq-muted">
                      {row.label}
                    </p>
                    <p className="text-sm text-rq-text break-words">
                      {row.value}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {about && (
        <div className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-rq-muted mb-2">
            About
          </h3>
          <div className="rounded-xl border border-rq-line bg-rq-elevated px-3.5 py-2.5 text-sm text-rq-text break-words">
            {about}
          </div>
        </div>
      )}
    </ModalShell>
  );
};

export default ContactChatDetails;
