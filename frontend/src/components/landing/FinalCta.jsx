import React from "react";
import { ArrowRight } from "lucide-react";
import { Reveal } from "../ui";

export default function FinalCta({ onSignIn }) {
  return (
    <section className="py-16">
      <div className="max-w-5xl mx-auto px-6">
        <Reveal>
          <div
            className="relative overflow-hidden rounded-3xl p-10 sm:p-14 text-center text-white shadow-xl"
            style={{
              background:
                "linear-gradient(135deg, #0B1F2E 0%, #0B3B3A 55%, #0E9F94 130%)",
            }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 -right-16 h-72 w-72 rounded-full blur-3xl rq-blob"
              style={{ backgroundColor: "#14B8A6", opacity: 0.25 }}
            />

            <div className="relative z-10 max-w-2xl mx-auto space-y-5">
              <h2 className="text-3xl sm:text-4xl font-bold leading-tight">
                Ready to jump in?
              </h2>
              <p className="text-base text-white/70">
                Sign in with your HRMS account and pick up where your team left
                off.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center justify-center gap-2 bg-white text-slate-900 rounded-xl h-12 px-6 font-semibold hover:brightness-95 transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <span>Sign in to Workspace</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
