import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Reveal } from "../ui";

const FAQ_ITEMS = [
  {
    q: "Who can use Requin Chat?",
    a: "Any Requin Solutions employee with an active HRMS account.",
  },
  {
    q: "Do I need a new password?",
    a: "No. Sign in with your HRMS email or employee ID and your HRMS password.",
  },
  {
    q: "How do I create a new channel?",
    a: "Use the plus button next to Channels in the sidebar. An admin approves new channels.",
  },
  {
    q: "What if I cannot sign in?",
    a: "Contact HR or IT support.",
  },
];

export default function Faq() {
  const [openIndex, setOpenIndex] = useState(null);

  const toggleItem = (idx) => {
    setOpenIndex((prev) => (prev === idx ? null : idx));
  };

  return (
    <section id="faq" className="scroll-mt-24 py-20">
      <div className="max-w-3xl mx-auto px-6">
        <div className="text-center space-y-3 mb-12">
          <p className="text-xs font-semibold uppercase tracking-wider text-rq-accent">
            FAQ
          </p>
          <h2 className="text-3xl sm:text-4xl font-bold text-rq-text">
            Frequently asked questions
          </h2>
        </div>

        <div className="space-y-3">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIndex === idx;
            const panelId = `faq-panel-${idx}`;

            return (
              <Reveal key={item.q} delay={idx * 60}>
                <div className="rounded-xl border border-rq-line bg-rq-sidebar">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggleItem(idx)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left font-medium text-rq-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent rounded-xl transition"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-rq-muted transition-transform duration-300 ${
                        isOpen ? "rotate-180 text-rq-accent" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  <div
                    id={panelId}
                    className={`grid transition-all duration-300 ${
                      isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                    }`}
                  >
                    <div className="overflow-hidden">
                      <p className="px-5 pb-4 text-sm text-rq-muted leading-relaxed">
                        {item.a}
                      </p>
                    </div>
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
