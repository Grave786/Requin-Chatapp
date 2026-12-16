import React from "react";
import {
  ArrowRight,
  Hash,
  MessageSquare,
  Paperclip,
  StickyNote,
  Video,
} from "lucide-react";
import { Button, Reveal } from "../ui";
import ProductPreview from "./ProductPreview";

const HIGHLIGHTS = [
  { icon: Hash, label: "Channels" },
  { icon: MessageSquare, label: "Direct messages" },
  { icon: Paperclip, label: "Files" },
  { icon: StickyNote, label: "Notes" },
  { icon: Video, label: "Calls" },
];

export default function Hero({ onSignIn }) {
  return (
    <section className="relative overflow-x-clip">
      {/* Decorative background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(var(--rq-line) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-24 h-96 w-96 rounded-full blur-3xl rq-blob"
        style={{ backgroundColor: "#14B8A6", opacity: 0.18 }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-12 right-0 h-96 w-96 rounded-full blur-3xl rq-blob"
        style={{
          backgroundColor: "#3B82F6",
          opacity: 0.12,
          animationDelay: "-6s",
        }}
      />

      <div className="relative max-w-7xl mx-auto px-6 py-16 desk:py-24 grid gap-14 desk:grid-cols-2 items-center">
        {/* Left column */}
        <div className="space-y-6">
          <Reveal delay={0}>
            <span className="inline-flex items-center rounded-full bg-rq-accent-soft text-rq-accent px-4 py-1.5 text-sm font-medium">
              Requin Solutions Internal Workspace
            </span>
          </Reveal>

          <Reveal delay={80}>
            <h1 className="text-4xl sm:text-5xl xl:text-6xl font-bold leading-tight text-rq-text">
              Team communication,{" "}
              <span
                className="bg-clip-text text-transparent"
                style={{
                  backgroundImage: "linear-gradient(90deg, #14B8A6, #3B82F6)",
                }}
              >
                built for speed.
              </span>
            </h1>
          </Reveal>

          <Reveal delay={160}>
            <p className="text-lg text-rq-muted max-w-xl leading-relaxed">
              Connect with every department across Requin Solutions using your
              HRMS credentials — real-time channels, direct messages, file
              sharing, and personal notes in a single focused workspace.
            </p>
          </Reveal>

          <Reveal delay={240}>
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  size="lg"
                  icon={<ArrowRight className="h-4 w-4" />}
                  onClick={onSignIn}
                >
                  Sign in to Workspace
                </Button>
                <a
                  href="#features"
                  className="h-12 px-5 text-base rounded-xl font-semibold transition inline-flex items-center justify-center bg-rq-elevated text-rq-text hover:bg-rq-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent focus-visible:ring-offset-2 focus-visible:ring-offset-rq-panel"
                >
                  See what&apos;s inside
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 pt-1">
                {HIGHLIGHTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <span
                      key={item.label}
                      className="inline-flex items-center gap-1.5 text-sm text-rq-muted"
                    >
                      <Icon className="h-4 w-4 text-rq-accent" />
                      <span>{item.label}</span>
                    </span>
                  );
                })}
              </div>
            </div>
          </Reveal>
        </div>

        {/* Right column */}
        <Reveal delay={200}>
          <ProductPreview />
        </Reveal>
      </div>
    </section>
  );
}
