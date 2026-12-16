import React, { useState, useEffect } from "react";
import { Hash, Lock, Send, Bell, CheckCircle2 } from "lucide-react";
import { Avatar } from "../ui";

const SAMPLE_MESSAGES = [
  {
    name: "Aarav",
    text: "Release notes for the Q4 sprint are uploaded.",
  },
  {
    name: "Priya",
    text: "Great, I will review them before the standup.",
  },
  {
    name: "Rohan",
    text: "Voice note attached with the demo walkthrough.",
  },
];

export default function ProductPreview() {
  const [step, setStep] = useState(1);

  useEffect(() => {
    const interval = setInterval(() => {
      setStep((prev) => (prev >= 5 ? 0 : prev + 1));
    }, 1800);
    return () => clearInterval(interval);
  }, []);

  const visibleCount = Math.min(step, SAMPLE_MESSAGES.length);
  const showTyping = step < SAMPLE_MESSAGES.length;

  return (
    <div className="relative" aria-hidden="true">
      {/* Floating glass card: top-right */}
      <div
        className="hidden desk:flex rq-float items-center gap-2 rounded-xl border border-rq-line bg-rq-panel px-3 py-2 shadow-lg absolute -top-4 -right-4 z-10"
        style={{
          background: "color-mix(in srgb, var(--rq-panel) 85%, transparent)",
          backdropFilter: "blur(10px)",
        }}
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-rq-accent-soft text-rq-accent">
          <Bell size={13} />
        </span>
        <span className="text-xs font-semibold text-rq-text">3 new</span>
      </div>

      {/* Floating glass card: bottom-left */}
      <div
        className="hidden desk:flex rq-float items-center gap-2 rounded-xl border border-rq-line bg-rq-panel px-3 py-2 shadow-lg absolute -bottom-4 -left-4 z-10"
        style={{
          background: "color-mix(in srgb, var(--rq-panel) 85%, transparent)",
          backdropFilter: "blur(10px)",
          animationDelay: "-3s",
        }}
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-rq-accent-soft text-rq-accent">
          <CheckCircle2 size={13} />
        </span>
        <span className="text-xs font-semibold text-rq-text">File shared</span>
      </div>

      {/* Window frame */}
      <div className="rounded-2xl border border-rq-line bg-rq-sidebar shadow-xl overflow-hidden">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-rq-line bg-rq-elevated px-4 py-3">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rq-faint" />
            <span className="h-2.5 w-2.5 rounded-full bg-rq-faint" />
            <span className="h-2.5 w-2.5 rounded-full bg-rq-faint" />
          </div>
          <span className="text-xs font-semibold text-rq-text">
            Requin Chat
          </span>
          <span className="rounded-full bg-rq-accent-soft px-2 py-0.5 text-[10px] font-semibold text-rq-accent">
            Preview
          </span>
        </div>

        {/* Body */}
        <div className="flex">
          {/* Narrow sidebar */}
          <div className="hidden sm:flex w-44 shrink-0 flex-col gap-4 border-r border-rq-line bg-rq-sidebar p-3">
            <div>
              <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-rq-faint mb-1.5">
                CHANNELS
              </p>
              <div className="space-y-0.5 text-xs">
                <div className="flex items-center gap-2 rounded-lg bg-rq-accent-soft px-2 py-1.5 font-medium text-rq-text">
                  <Hash size={13} className="text-rq-accent shrink-0" />
                  <span className="truncate">engineering</span>
                </div>
                <div className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-rq-muted">
                  <Lock size={13} className="shrink-0" />
                  <span className="truncate">leadership</span>
                </div>
                <div className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-rq-muted">
                  <Hash size={13} className="shrink-0" />
                  <span className="truncate">design</span>
                </div>
                <div className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-rq-muted">
                  <Hash size={13} className="shrink-0" />
                  <span className="truncate">announcements</span>
                </div>
              </div>
            </div>

            <div>
              <p className="px-2 text-[10px] font-semibold uppercase tracking-wider text-rq-faint mb-1.5">
                DIRECT MESSAGES
              </p>
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center gap-2 px-2 py-0.5 text-rq-text">
                  <Avatar name="Aarav Sharma" size={22} online={true} />
                  <span className="truncate">Aarav</span>
                </div>
                <div className="flex items-center gap-2 px-2 py-0.5 text-rq-muted">
                  <Avatar name="Priya Patel" size={22} online={true} />
                  <span className="truncate">Priya</span>
                </div>
                <div className="flex items-center gap-2 px-2 py-0.5 text-rq-muted">
                  <Avatar name="Rohan Mehta" size={22} online={false} />
                  <span className="truncate">Rohan</span>
                </div>
              </div>
            </div>
          </div>

          {/* Main pane */}
          <div className="flex-1 min-w-0 bg-rq-panel p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-1.5 pb-2.5 border-b border-rq-line">
                <Hash size={14} className="text-rq-accent" />
                <span className="text-xs font-semibold text-rq-text">
                  engineering
                </span>
              </div>

              <div className="h-72 py-3 space-y-3 overflow-hidden">
                {SAMPLE_MESSAGES.slice(0, visibleCount).map((m) => (
                  <div
                    key={m.name}
                    className="flex items-start gap-2.5 rq-fade-in"
                  >
                    <Avatar name={m.name} size={28} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-rq-text">
                        {m.name}
                      </p>
                      <p className="text-xs text-rq-muted leading-relaxed">
                        {m.text}
                      </p>
                    </div>
                  </div>
                ))}

                {showTyping && (
                  <div className="flex items-center gap-1.5 px-1 pt-1">
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-rq-faint animate-bounce"
                      style={{ animationDelay: "0ms" }}
                    />
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-rq-faint animate-bounce"
                      style={{ animationDelay: "150ms" }}
                    />
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-rq-faint animate-bounce"
                      style={{ animationDelay: "300ms" }}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Fake composer */}
            <div className="flex items-center justify-between rounded-xl border border-rq-line bg-rq-elevated px-3 py-2 text-xs text-rq-faint">
              <span>Message #engineering</span>
              <Send size={13} className="text-rq-accent" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
