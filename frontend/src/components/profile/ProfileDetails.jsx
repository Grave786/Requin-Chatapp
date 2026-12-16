import React, { useState, useRef, useEffect } from "react";
import {
  Briefcase,
  Building2,
  IdCard,
  Mail,
  Copy,
  Check,
} from "lucide-react";
import { IconButton } from "../ui";
import { cleanValue, jobRole } from "../../utilis/format";

export default function ProfileDetails({ user }) {
  const [copiedKey, setCopiedKey] = useState(null);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!user) return null;

  const handleCopy = async (key, value) => {
    try {
      await navigator.clipboard.writeText(String(value));
      setCopiedKey(key);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopiedKey(null), 1500);
    } catch (e) {
      // Ignore clipboard permission errors
    }
  };

  const roleTitle = jobRole(user);
  const designationValue = cleanValue(user.designation);

  const workRows = [
    {
      key: "role",
      icon: Briefcase,
      label: "Role",
      value: roleTitle,
    },
    {
      key: "designation",
      icon: Briefcase,
      label: "Designation",
      value: designationValue !== roleTitle ? designationValue : "",
    },
    {
      key: "department",
      icon: Building2,
      label: "Department",
      value: cleanValue(user.department),
    },
    {
      key: "employeeId",
      icon: IdCard,
      label: "Employee ID",
      value: cleanValue(user.employeeId),
    },
  ].filter((row) => Boolean(row.value));

  const contactRows = [
    {
      key: "email",
      icon: Mail,
      label: "Email",
      value: cleanValue(user.email),
    },
  ].filter((row) => Boolean(row.value));

  if (workRows.length === 0 && contactRows.length === 0) {
    return null;
  }

  const renderSection = (title, rows, copyable = false) => (
    <div className="rounded-2xl border border-rq-line bg-rq-elevated p-4 space-y-3">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-rq-muted">
        {title}
      </h4>
      <div className="space-y-3">
        {rows.map((row) => {
          const Icon = row.icon;
          const isCopied = copiedKey === row.key;
          return (
            <div
              key={row.key}
              className="flex items-start justify-between gap-2 rounded-lg p-1.5 -mx-1.5 hover:bg-rq-hover transition-colors"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <Icon size={16} className="text-rq-muted shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] uppercase tracking-wide text-rq-muted">
                    {row.label}
                  </p>
                  <p className="text-sm text-rq-text break-words">{row.value}</p>
                </div>
              </div>
              {copyable && (
                <IconButton
                  icon={isCopied ? Check : Copy}
                  label={isCopied ? `Copied ${row.label}` : `Copy ${row.label}`}
                  onClick={() => handleCopy(row.key, row.value)}
                  size={14}
                  active={isCopied}
                  className="shrink-0"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {workRows.length > 0 && renderSection("Work", workRows, false)}
      {contactRows.length > 0 && renderSection("Contact", contactRows, true)}
    </div>
  );
}
