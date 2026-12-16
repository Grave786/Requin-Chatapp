import React from "react";
import { Check, ShieldCheck } from "lucide-react";
import { Reveal } from "../ui";

const SECURITY_POINTS = [
  "Sign in with your existing HRMS account",
  "New channels are approved by an admin",
  "Sessions end automatically when they expire",
];

export default function Security() {
  return (
    <section id="security" className="scroll-mt-24 py-20">
      <div className="max-w-7xl mx-auto px-6">
        <div className="grid gap-12 desk:grid-cols-2 items-center">
          <Reveal>
            <div className="space-y-6">
              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-rq-accent">
                  Security and access
                </p>
                <h2 className="text-3xl sm:text-4xl font-bold text-rq-text">
                  Built for internal use
                </h2>
                <p className="text-base text-rq-muted max-w-xl">
                  Requin Chat is for Requin Solutions employees only.
                </p>
              </div>

              <div className="space-y-3.5">
                {SECURITY_POINTS.map((point) => (
                  <div key={point} className="flex items-center gap-3">
                    <span className="h-6 w-6 shrink-0 rounded-full bg-rq-accent-soft text-rq-accent flex items-center justify-center">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-sm text-rq-text">{point}</span>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>

          <Reveal delay={140}>
            <div
              aria-hidden="true"
              className="rounded-2xl border border-rq-line bg-rq-sidebar p-8 space-y-6 shadow-lg"
            >
              <div className="flex items-center gap-4">
                <div
                  className="h-16 w-16 shrink-0 rounded-2xl flex items-center justify-center text-white rq-float shadow-md"
                  style={{
                    backgroundImage:
                      "linear-gradient(135deg, #14B8A6 0%, #3B82F6 100%)",
                  }}
                >
                  <ShieldCheck className="h-8 w-8" />
                </div>
                <div className="space-y-1">
                  <p className="text-base font-semibold text-rq-text">
                    Requin Solutions
                  </p>
                  <p className="text-xs text-rq-muted">
                    HRMS Verified Access
                  </p>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <div className="h-3 w-4/5 rounded-full bg-rq-elevated" />
                <div className="h-3 w-3/5 rounded-full bg-rq-elevated" />
                <div className="h-10 w-full rounded-xl bg-rq-elevated border border-rq-line" />
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
