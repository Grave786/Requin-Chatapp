import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { ThemeToggle } from "../ui";
import logo_copy2 from "../../utilis/Images/logo_copy2.png";
import AuthShowcase from "./AuthShowcase";

export default function AuthShell({
  children,
  backTo = "/",
  backLabel = "Back to home",
}) {
  return (
    <div className="rq-app rq-auth-root rq-scroll">
      <div className="rq-auth">
        <aside className="rq-auth-left">
          <AuthShowcase />
        </aside>

        <main className="relative flex min-w-0 flex-col px-6 py-6 sm:px-10">
          <div className="flex items-center justify-between">
            <Link
              to={backTo}
              className="inline-flex items-center gap-2 text-sm text-rq-muted hover:text-rq-text transition"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{backLabel}</span>
            </Link>
            <ThemeToggle />
          </div>

          <div className="flex flex-1 items-center justify-center py-8">
            <div className="w-full max-w-md">
              <div className="rq-auth-mobile-brand flex flex-col items-center gap-2.5 mb-6">
                <div className="inline-flex items-center rounded-xl bg-rq-elevated px-3 py-1.5 shadow-sm border border-rq-line">
                  <img
                    src={logo_copy2}
                    alt="Requin Chat"
                    className="h-9 w-auto"
                  />
                </div>
                <span className="text-sm font-semibold text-rq-text">
                  Requin Chat
                </span>
              </div>
              {children}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
