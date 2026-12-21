import React, { useState, useEffect, Suspense } from "react";
import lazyWithRetry from "../utilis/lazyWithRetry";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Users, History, LogOut, Building2, MessageSquarePlus } from "lucide-react";
import { logoutRoute, fetchingCurrentUserDetails } from "../utilis/APIRoutes";
import { getStoredUser, clearAuthSession, hasActiveSession } from "../utilis/authStorage";
import { isSuperAdmin } from "../utilis/format";
import { IconButton, Spinner, ThemeToggle, ConfirmDialog } from "../components/ui";

const GetAllUsers = lazyWithRetry(() => import("../pages/GetAllUsers"));
const ChatHistory = lazyWithRetry(() => import("./ChatHistory"));
const FeedbackInbox = lazyWithRetry(() => import("../components/admin/FeedbackInbox"));

function TabFallback() {
  return (
    <div className="flex flex-1 items-center justify-center gap-2 py-12">
      <Spinner size={22} />
      <span className="text-sm text-rq-muted">Loading module...</span>
    </div>
  );
}

const Admin = ({ embedded = false, onBack }) => {
  const [authorized, setAuthorized] = useState(null);
  const [activeTab, setActiveTab] = useState("users");
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    if (!hasActiveSession()) {
      navigate("/login", { replace: true });
      return;
    }
    const storedUser = getStoredUser();
    let userId = null;
    try {
      const parsed = storedUser ? JSON.parse(storedUser) : null;
      userId = parsed?._id || parsed;
    } catch {
      userId = storedUser || null;
    }
    if (!userId) {
      navigate("/login", { replace: true });
      return;
    }

    axios
      .get(`${fetchingCurrentUserDetails}/${userId}`)
      .then((response) => {
        if (cancelled) return;
        if (!isSuperAdmin(response.data?.user)) {
          navigate("/", { replace: true });
          return;
        }
        setAuthorized(true);
      })
      .catch(() => {
        if (!cancelled) navigate("/", { replace: true });
      });

    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      const stored = getStoredUser();
      const parsed = stored ? JSON.parse(stored) : null;
      const id = parsed?._id || parsed;
      if (id) {
        await axios.get(`${logoutRoute}/${id}`).catch(() => {});
      }
    } finally {
      clearAuthSession();
      setIsLoggingOut(false);
      setLogoutConfirmOpen(false);
      navigate("/login", { replace: true });
    }
  };

  if (authorized === null) {
    return (
      <div className="rq-app flex h-screen items-center justify-center gap-3">
        <Spinner size={24} />
        <span className="text-sm text-rq-muted">Verifying access...</span>
      </div>
    );
  }

  return (
    <div className={`${embedded ? "flex-1 min-h-0" : "rq-app h-screen"} flex flex-col overflow-hidden`}>
      <header className="h-14 px-5 border-b border-rq-line bg-rq-sidebar flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <IconButton
            icon={ArrowLeft}
            label="Back to chat"
            onClick={() => (onBack ? onBack() : navigate("/", { replace: true }))}
          />
          <h1 className="text-base font-semibold text-rq-text">Admin Panel</h1>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <IconButton
            icon={LogOut}
            label="Sign Out"
            danger
            onClick={() => setLogoutConfirmOpen(true)}
          />
        </div>
      </header>

      <div className="px-5 py-2.5 border-b border-rq-line bg-rq-panel flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-1.5" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "users"}
            onClick={() => setActiveTab("users")}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${
              activeTab === "users"
                ? "bg-rq-accent text-white"
                : "text-rq-muted hover:bg-rq-hover hover:text-rq-text"
            }`}
          >
            <Users size={15} />
            <span>Users</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "chatHistory"}
            onClick={() => setActiveTab("chatHistory")}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${
              activeTab === "chatHistory"
                ? "bg-rq-accent text-white"
                : "text-rq-muted hover:bg-rq-hover hover:text-rq-text"
            }`}
          >
            <History size={15} />
            <span>Chat History</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "feedback"}
            onClick={() => setActiveTab("feedback")}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${
              activeTab === "feedback"
                ? "bg-rq-accent text-white"
                : "text-rq-muted hover:bg-rq-hover hover:text-rq-text"
            }`}
          >
            <MessageSquarePlus size={15} />
            <span>Feedback</span>
          </button>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-full border border-rq-line bg-rq-elevated px-3 py-1 text-xs text-rq-muted">
          <Building2 size={13} className="text-rq-accent shrink-0" />
          <span>Users are managed in HRMS</span>
        </div>
      </div>

      <main className="flex-1 min-h-0 flex flex-col overflow-hidden bg-rq-panel">
        <Suspense fallback={<TabFallback />}>
          {activeTab === "users" ? (
            <GetAllUsers embedded />
          ) : activeTab === "chatHistory" ? (
            <ChatHistory embedded />
          ) : (
            <FeedbackInbox />
          )}
        </Suspense>
      </main>

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Log out?"
        message="Log out? You will need to sign in again."
        confirmLabel="Log out"
        tone="danger"
        loading={isLoggingOut}
        onConfirm={handleLogout}
        onCancel={() => setLogoutConfirmOpen(false)}
      />
    </div>
  );
};

export default Admin;
