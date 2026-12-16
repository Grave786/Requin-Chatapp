import React from "react";
import { MessageSquare, Paperclip, Video, ShieldCheck, Send } from "lucide-react";
import logo_copy2 from "../../utilis/Images/logo_copy2.png";

const FEATURES = [
  {
    icon: MessageSquare,
    color: "#14B8A6",
    label: "Channels and direct messages",
    delay: "100ms",
  },
  {
    icon: Paperclip,
    color: "#3B82F6",
    label: "File sharing and voice notes",
    delay: "170ms",
  },
  {
    icon: Video,
    color: "#8B5CF6",
    label: "Voice and video calls",
    delay: "240ms",
  },
  {
    icon: ShieldCheck,
    color: "#22C55E",
    label: "Signs in with your HRMS account",
    delay: "310ms",
  },
];

const MOCK_ROWS = [
  { tint: "rgba(20, 184, 166, 0.25)", w1: "w-24", w2: "w-48" },
  { tint: "rgba(59, 130, 246, 0.25)", w1: "w-20", w2: "w-56" },
  { tint: "rgba(139, 92, 246, 0.25)", w1: "w-28", w2: "w-40" },
];

export default function AuthShowcase() {
  const currentYear = new Date().getFullYear();

  return (
    <div
      className="relative flex w-full flex-col justify-between overflow-hidden p-12 text-white"
      style={{
        background:
          "linear-gradient(160deg, #0B1B2B 0%, #0A2A3A 45%, #0B3B3A 100%)",
      }}
    >
      {/* Decorative layers */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-20 h-96 w-96 rounded-full blur-3xl rq-blob"
        style={{ backgroundColor: "#14B8A6", opacity: 0.22 }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -right-16 h-96 w-96 rounded-full blur-3xl rq-blob"
        style={{
          backgroundColor: "#3B82F6",
          opacity: 0.16,
          animationDelay: "-6s",
        }}
      />

      {/* TOP */}
      <div className="relative z-10 flex items-center gap-3.5">
        <div className="inline-flex h-11 items-center rounded-xl bg-white px-2 shadow-sm">
          <img src={logo_copy2} alt="Requin Chat" className="h-8 w-auto" />
        </div>
        <div>
          <p className="text-xl font-semibold leading-tight text-white">
            Requin Chat
          </p>
          <p
            className="text-xs font-semibold tracking-widest uppercase"
            style={{ color: "#2DD4BF" }}
          >
            TEAM COMMUNICATION
          </p>
        </div>
      </div>

      {/* MIDDLE */}
      <div className="relative z-10 my-8 space-y-6">
        <div className="space-y-3">
          <h1 className="text-4xl xl:text-5xl font-bold leading-tight">
            Your team&apos;s conversations,{" "}
            <span
              className="bg-clip-text text-transparent"
              style={{
                backgroundImage: "linear-gradient(90deg, #5EEAD4, #60A5FA)",
              }}
            >
              all in one place.
            </span>
          </h1>
          <p
            className="text-lg max-w-xl leading-relaxed"
            style={{ color: "rgba(255,255,255,0.7)" }}
          >
            Channels, direct messages, files and notes in one focused workspace
            for Requin Solutions.
          </p>
        </div>

        <div className="space-y-3.5 pt-1">
          {FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="flex items-center gap-4 rq-rise"
                style={{ animationDelay: item.delay }}
              >
                <div
                  className="h-11 w-11 shrink-0 rounded-xl flex items-center justify-center border"
                  style={{
                    backgroundColor: `${item.color}1F`,
                    borderColor: `${item.color}40`,
                  }}
                >
                  <Icon
                    className="h-5 w-5"
                    style={{ color: item.color }}
                    aria-hidden="true"
                  />
                </div>
                <span
                  className="text-base font-medium"
                  style={{ color: "rgba(255,255,255,0.88)" }}
                >
                  {item.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* BOTTOM */}
      <div className="relative z-10 space-y-4">
        <div className="rq-auth-preview">
          <div
            aria-hidden="true"
            className="rq-float rounded-2xl border border-white/10 bg-white/5 backdrop-blur p-5 max-w-lg space-y-4"
          >
            <div className="flex items-center justify-between">
              <span
                className="inline-flex items-center rounded-full px-3 py-1 text-xs font-medium"
                style={{
                  backgroundColor: "rgba(20, 184, 166, 0.18)",
                  color: "#5EEAD4",
                }}
              >
                # engineering
              </span>
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: "#22C55E" }}
              />
            </div>

            <div className="space-y-3">
              {MOCK_ROWS.map((row, idx) => (
                <div key={idx} className="flex items-center gap-3">
                  <div
                    className="h-8 w-8 shrink-0 rounded-full"
                    style={{ backgroundColor: row.tint }}
                  />
                  <div className="flex-1 space-y-1.5">
                    <div className={`h-2.5 rounded-full bg-white/15 ${row.w1}`} />
                    <div className={`h-2.5 rounded-full bg-white/10 ${row.w2}`} />
                  </div>
                </div>
              ))}
            </div>

            <div className="h-10 rounded-xl bg-white/5 border border-white/10 px-3 flex items-center justify-end">
              <div
                className="h-6 w-6 rounded-full flex items-center justify-center"
                style={{ backgroundColor: "#14B8A6" }}
              >
                <Send className="h-3 w-3 text-white" />
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs" style={{ color: "rgba(255,255,255,0.45)" }}>
          Internal use only &middot; &copy; {currentYear} Requin Solutions Pvt
          Ltd
        </p>
      </div>
    </div>
  );
}
