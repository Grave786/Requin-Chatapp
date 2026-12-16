import React from "react";
import { ArrowUp } from "lucide-react";
import logo_copy2 from "../../utilis/Images/logo_copy2.png";

export default function SiteFooter() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-rq-line">
      <div className="max-w-7xl mx-auto px-6 py-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-2.5">
          <div className="inline-flex items-center rounded-xl bg-rq-elevated px-3 py-1.5 shadow-sm border border-rq-line">
            <img src={logo_copy2} alt="Requin Chat" className="h-8 w-auto" />
          </div>
          <p className="text-sm text-rq-muted">
            Internal use only &middot; &copy; {currentYear} Requin Solutions Pvt
            Ltd
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <a
            href="#features"
            className="text-sm text-rq-muted hover:text-rq-text transition"
          >
            Features
          </a>
          <a
            href="#how"
            className="text-sm text-rq-muted hover:text-rq-text transition"
          >
            How it works
          </a>
          <a
            href="#security"
            className="text-sm text-rq-muted hover:text-rq-text transition"
          >
            Security
          </a>
          <a
            href="#faq"
            className="text-sm text-rq-muted hover:text-rq-text transition"
          >
            FAQ
          </a>
          <a
            href="#top"
            className="inline-flex items-center gap-1.5 text-sm text-rq-muted hover:text-rq-text transition"
          >
            <span>Back to top</span>
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </footer>
  );
}
