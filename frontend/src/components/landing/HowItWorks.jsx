import React from "react";
import { Reveal } from "../ui";

const STEPS = [
  {
    number: 1,
    title: "Sign in",
    description:
      "Use your existing HRMS email or employee ID. No new password.",
  },
  {
    number: 2,
    title: "Find your people",
    description:
      "Search colleagues, open a direct message or join a channel.",
  },
  {
    number: 3,
    title: "Start collaborating",
    description: "Chat, share files, take notes and jump on a call.",
  },
];

export default function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-24 py-20">
      <div className="max-w-7xl mx-auto px-6">
        <div className="text-center max-w-2xl mx-auto space-y-3 mb-14">
          <p className="text-xs font-semibold uppercase tracking-wider text-rq-accent">
            How it works
          </p>
          <h2 className="text-3xl sm:text-4xl font-bold text-rq-text">
            Up and running in three steps
          </h2>
        </div>

        <div className="relative">
          <div
            aria-hidden="true"
            className="hidden desk:block absolute top-11 left-[16%] right-[16%] border-t-2 border-dashed border-rq-line"
          />

          <div className="grid gap-6 desk:grid-cols-3 relative">
            {STEPS.map((step, index) => (
              <Reveal key={step.number} delay={index * 90}>
                <div className="h-full rounded-2xl border border-rq-line bg-rq-sidebar p-6 space-y-4">
                  <div
                    style={{ color: "#ffffff" }}
                    className="h-10 w-10 rounded-full bg-rq-accent text-white font-semibold flex items-center justify-center relative z-10"
                  >
                    {step.number}
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-base font-semibold text-rq-text">
                      {step.title}
                    </h3>
                    <p className="text-sm text-rq-muted leading-relaxed">
                      {step.description}
                    </p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
