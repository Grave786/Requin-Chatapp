import React from "react";
import {
  Hash,
  MessageSquare,
  Users,
  Paperclip,
  StickyNote,
  Video,
} from "lucide-react";
import { Reveal } from "../ui";

const FEATURE_CARDS = [
  {
    icon: Hash,
    title: "Channels",
    description:
      "Organize work by team, project or topic. New channels go through admin approval.",
  },
  {
    icon: MessageSquare,
    title: "Direct messages",
    description:
      "Talk one to one with anyone in the company and see who is online.",
  },
  {
    icon: Users,
    title: "Group chats",
    description: "Bring a few people together for a quick discussion.",
  },
  {
    icon: Paperclip,
    title: "Files and voice notes",
    description:
      "Share documents, images and voice messages, and find them again under Files.",
  },
  {
    icon: StickyNote,
    title: "Personal notes",
    description: "Keep your own notes with tags, pins and attachments.",
  },
  {
    icon: Video,
    title: "Voice and video calls",
    description:
      "Start a call with a teammate right from the conversation.",
  },
];

export default function Features() {
  return (
    <section id="features" className="scroll-mt-24 py-20">
      <div className="max-w-7xl mx-auto px-6">
        <div className="text-center max-w-2xl mx-auto space-y-3 mb-12">
          <p className="text-xs font-semibold uppercase tracking-wider text-rq-accent">
            Features
          </p>
          <h2 className="text-3xl sm:text-4xl font-bold text-rq-text">
            Everything your team needs to stay in sync
          </h2>
          <p className="text-base text-rq-muted">
            One workspace for conversations, files and notes.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 desk:grid-cols-3">
          {FEATURE_CARDS.map((card, index) => {
            const Icon = card.icon;
            return (
              <Reveal key={card.title} delay={index * 70}>
                <div className="h-full group rounded-2xl border border-rq-line bg-rq-sidebar p-6 transition hover:-translate-y-1 hover:border-rq-accent hover:shadow-xl">
                  <div className="h-11 w-11 rounded-xl bg-rq-accent-soft text-rq-accent flex items-center justify-center mb-4 transition-transform group-hover:scale-110">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-semibold text-rq-text mb-1.5">
                    {card.title}
                  </h3>
                  <p className="text-sm text-rq-muted leading-relaxed">
                    {card.description}
                  </p>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
