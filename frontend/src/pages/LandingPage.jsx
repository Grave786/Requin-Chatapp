import React from "react";
import { useNavigate } from "react-router-dom";
import logo_copy2 from "../utilis/Images/logo_copy2.png";
import { ThemeToggle } from "../components/ui";
import Hero from "../components/landing/Hero";
import Features from "../components/landing/Features";
import HowItWorks from "../components/landing/HowItWorks";
import Security from "../components/landing/Security";
import Faq from "../components/landing/Faq";
import FinalCta from "../components/landing/FinalCta";
import SiteFooter from "../components/landing/SiteFooter";

export default function LandingPage() {
  const navigate = useNavigate();

  return (
    <div
      id="top"
      className="rq-app fixed inset-0 overflow-y-auto overflow-x-hidden scroll-smooth rq-scroll"
    >
      <header
        className="sticky top-0 z-30 border-b border-rq-line bg-rq-app"
        style={{
          background: "color-mix(in srgb, var(--rq-app) 82%, transparent)",
          backdropFilter: "blur(12px)",
        }}
      >
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <a
            href="#top"
            className="inline-flex items-center rounded-xl bg-rq-elevated px-3 py-1.5 shadow-sm border border-rq-line"
          >
            <img src={logo_copy2} alt="Requin Chat" className="h-9 w-auto" />
          </a>

          <nav className="hidden desk:flex items-center gap-8">
            <a href="#features" className="text-sm text-rq-muted hover:text-rq-text transition">
              Features
            </a>
            <a href="#how" className="text-sm text-rq-muted hover:text-rq-text transition">
              How it works
            </a>
            <a href="#security" className="text-sm text-rq-muted hover:text-rq-text transition">
              Security
            </a>
            <a href="#faq" className="text-sm text-rq-muted hover:text-rq-text transition">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => navigate("/login")}
              className="rounded-lg bg-rq-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 transition"
            >
              Sign in
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <Hero onSignIn={() => navigate("/login")} />
        <Features />
        <HowItWorks />
        <Security />
        <Faq />
        <FinalCta onSignIn={() => navigate("/login")} />
      </main>

      <SiteFooter />
    </div>
  );
}
