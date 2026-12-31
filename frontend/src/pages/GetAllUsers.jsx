import React, { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Users,
  Search,
  RefreshCw,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Building2,
} from "lucide-react";
import { adminUsersRoute, adminUserDiagnosticsRoute } from "../utilis/APIRoutes";
import {
  Avatar,
  IconButton,
  EmptyState,
  ThemeToggle,
  Skeleton,
} from "../components/ui";

const PAGE_SIZE = 20;

function UsersTableSkeleton() {
  const handleToggleDiagnostics = async (targetUser) => {
    const uid = String(targetUser?._id || "");
    if (!uid || togglingDiagId === uid) return;
    const nextEnabled = !targetUser.diagnosticsEnabled;
    setTogglingDiagId(uid);
    try {
      await axios.put(adminUserDiagnosticsRoute(uid), { enabled: nextEnabled });
      setUsers((prev) =>
        prev.map((item) =>
          String(item._id) === uid
            ? { ...item, diagnosticsEnabled: nextEnabled }
            : item
        )
      );
    } catch (err) {
      setError(
        err?.response?.data?.msg ||
          err?.response?.data?.message ||
          "Failed to update diagnostics permission."
      );
    } finally {
      setTogglingDiagId("");
    }
  };

  return (
    <div className="space-y-2.5 p-4" aria-label="Loading users">
      {Array.from({ length: 8 }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center gap-4 rounded-xl border border-rq-line bg-rq-elevated px-4 py-3"
        >
          <Skeleton className="h-9 w-9 rounded-full shrink-0" />
          <Skeleton className="h-3.5 w-36" />
          <Skeleton className="h-3.5 w-44 hidden sm:block" />
          <Skeleton className="h-3.5 w-20 hidden md:block" />
          <Skeleton className="h-3.5 w-24 hidden lg:block" />
          <Skeleton className="h-5 w-16 rounded-full ml-auto" />
        </div>
      ))}
    </div>
  );
}

const GetAllUsers = ({ embedded = false }) => {
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [roleOptions, setRoleOptions] = useState([]);
  const [statusOptions, setStatusOptions] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [togglingDiagId, setTogglingDiagId] = useState("");

  const abortRef = useRef(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    const handleToggleDiagnostics = async (targetUser) => {
    const uid = String(targetUser?._id || "");
    if (!uid || togglingDiagId === uid) return;
    const nextEnabled = !targetUser.diagnosticsEnabled;
    setTogglingDiagId(uid);
    try {
      await axios.put(adminUserDiagnosticsRoute(uid), { enabled: nextEnabled });
      setUsers((prev) =>
        prev.map((item) =>
          String(item._id) === uid
            ? { ...item, diagnosticsEnabled: nextEnabled }
            : item
        )
      );
    } catch (err) {
      setError(
        err?.response?.data?.msg ||
          err?.response?.data?.message ||
          "Failed to update diagnostics permission."
      );
    } finally {
      setTogglingDiagId("");
    }
  };

  return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchUsers = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError("");

    try {
      const response = await axios.get(adminUsersRoute, {
        params: {
          page,
          limit: PAGE_SIZE,
          ...(debouncedSearch ? { search: debouncedSearch } : {}),
          ...(roleFilter !== "all" ? { role: roleFilter } : {}),
          ...(statusFilter !== "all" ? { status: statusFilter } : {}),
        },
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;
      setUsers(response.data?.users || []);
      setTotal(Number(response.data?.total || 0));
      setTotalPages(Number(response.data?.totalPages || 1));
      if (Array.isArray(response.data?.filters?.roles)) {
        setRoleOptions(response.data.filters.roles);
      }
      if (Array.isArray(response.data?.filters?.statuses)) {
        setStatusOptions(response.data.filters.statuses);
      }
    } catch (err) {
      if (err?.name === "CanceledError" || err?.code === "ERR_CANCELED") return;
      if (err?.response?.status === 403) {
        navigate("/", { replace: true });
        return;
      }
      setError(
        err?.response?.data?.message || "Could not load HRMS users. Please try again."
      );
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [page, debouncedSearch, roleFilter, statusFilter, navigate]);

  useEffect(() => {
    fetchUsers();
    const handleToggleDiagnostics = async (targetUser) => {
    const uid = String(targetUser?._id || "");
    if (!uid || togglingDiagId === uid) return;
    const nextEnabled = !targetUser.diagnosticsEnabled;
    setTogglingDiagId(uid);
    try {
      await axios.put(adminUserDiagnosticsRoute(uid), { enabled: nextEnabled });
      setUsers((prev) =>
        prev.map((item) =>
          String(item._id) === uid
            ? { ...item, diagnosticsEnabled: nextEnabled }
            : item
        )
      );
    } catch (err) {
      setError(
        err?.response?.data?.msg ||
          err?.response?.data?.message ||
          "Failed to update diagnostics permission."
      );
    } finally {
      setTogglingDiagId("");
    }
  };

  return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, [fetchUsers, reloadNonce]);

  const handleToggleDiagnostics = async (targetUser) => {
    const uid = String(targetUser?._id || "");
    if (!uid || togglingDiagId === uid) return;
    const nextEnabled = !targetUser.diagnosticsEnabled;
    setTogglingDiagId(uid);
    try {
      await axios.put(adminUserDiagnosticsRoute(uid), { enabled: nextEnabled });
      setUsers((prev) =>
        prev.map((item) =>
          String(item._id) === uid
            ? { ...item, diagnosticsEnabled: nextEnabled }
            : item
        )
      );
    } catch (err) {
      setError(
        err?.response?.data?.msg ||
          err?.response?.data?.message ||
          "Failed to update diagnostics permission."
      );
    } finally {
      setTogglingDiagId("");
    }
  };

  return (
    <div className={`flex flex-col min-h-0 flex-1 ${embedded ? "" : "rq-app h-screen"}`}>
      {!embedded && (
        <header className="h-14 px-5 border-b border-rq-line bg-rq-sidebar flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <IconButton icon={ArrowLeft} label="Back to Admin Panel" onClick={() => navigate("/admin-panel")} />
            <h1 className="text-base font-semibold text-rq-text">HRMS Users</h1>
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-rq-line bg-rq-elevated px-3 py-1 text-xs text-rq-muted">
              <Building2 size={13} className="text-rq-accent" />
              <span>Users are managed in HRMS</span>
            </div>
            <ThemeToggle />
          </div>
        </header>
      )}

      <div className="px-5 py-3 border-b border-rq-line bg-rq-panel flex flex-wrap items-center gap-3 shrink-0">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-rq-muted pointer-events-none"
          />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search name, email, employee ID, role..."
            className="w-full rounded-lg border border-rq-line bg-rq-elevated pl-9 pr-3 py-1.5 text-sm text-rq-text placeholder:text-rq-muted focus:outline-none focus:border-rq-accent"
          />
        </div>

        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by HRMS role"
          className="rounded-lg border border-rq-line bg-rq-elevated px-3 py-1.5 text-sm text-rq-text focus:outline-none focus:border-rq-accent"
        >
          <option value="all">All roles</option>
          {roleOptions.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by status"
          className="rounded-lg border border-rq-line bg-rq-elevated px-3 py-1.5 text-sm text-rq-text focus:outline-none focus:border-rq-accent"
        >
          <option value="all">All statuses</option>
          {statusOptions.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <div className="ml-auto flex items-center gap-2 text-xs text-rq-muted">
          <span>{total} users</span>
          <IconButton
            icon={RefreshCw}
            label="Refresh users"
            onClick={() => setReloadNonce((n) => n + 1)}
            disabled={loading}
            className={loading ? "animate-spin text-rq-accent" : ""}
          />
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-auto rq-scroll">
        {loading ? (
          <UsersTableSkeleton />
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center gap-3">
            <AlertCircle size={28} className="text-rq-danger" />
            <p className="text-sm text-rq-text font-medium">{error}</p>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="rounded-lg bg-rq-accent text-white px-4 py-1.5 text-sm font-medium hover:opacity-90 transition"
            >
              Retry
            </button>
          </div>
        ) : users.length === 0 ? (
          <div className="py-12">
            <EmptyState
              icon={Users}
              title="No users found"
              hint="Try adjusting your search or filters"
            />
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-rq-sidebar border-b border-rq-line text-xs uppercase tracking-wider text-rq-muted">
              <tr>
                <th className="py-3 px-4 font-semibold">User</th>
                <th className="py-3 px-4 font-semibold">Email</th>
                <th className="py-3 px-4 font-semibold">Employee ID</th>
                <th className="py-3 px-4 font-semibold">HRMS Role</th>
                <th className="py-3 px-4 font-semibold">Department</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Chat Access</th>
                <th className="py-3 px-4 font-semibold">Diagnostics</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rq-line text-sm">
              {users.map((u) => {
                const isActiveStatus =
                  String(u.status || "").toLowerCase() === "active";
                const hasChatAccess = u.chatAccess === "active";
                const handleToggleDiagnostics = async (targetUser) => {
    const uid = String(targetUser?._id || "");
    if (!uid || togglingDiagId === uid) return;
    const nextEnabled = !targetUser.diagnosticsEnabled;
    setTogglingDiagId(uid);
    try {
      await axios.put(adminUserDiagnosticsRoute(uid), { enabled: nextEnabled });
      setUsers((prev) =>
        prev.map((item) =>
          String(item._id) === uid
            ? { ...item, diagnosticsEnabled: nextEnabled }
            : item
        )
      );
    } catch (err) {
      setError(
        err?.response?.data?.msg ||
          err?.response?.data?.message ||
          "Failed to update diagnostics permission."
      );
    } finally {
      setTogglingDiagId("");
    }
  };

  return (
                  <tr
                    key={u._id}
                    className="hover:bg-rq-hover transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar src={u.profilePicture} name={u.username} size={34} />
                        <span className="font-medium text-rq-text truncate">
                          {u.username}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-rq-muted truncate max-w-[220px]">
                      {u.email || "—"}
                    </td>
                    <td className="py-3 px-4 text-rq-text whitespace-nowrap">
                      {u.employeeId || "—"}
                    </td>
                    <td className="py-3 px-4 text-rq-text whitespace-nowrap">
                      {u.hrmsRole || "—"}
                    </td>
                    <td className="py-3 px-4 text-rq-muted whitespace-nowrap">
                      {u.department || "—"}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          isActiveStatus
                            ? "bg-rq-accent-soft text-rq-accent"
                            : "bg-rq-elevated text-rq-muted border border-rq-line"
                        }`}
                      >
                        {u.status || "Unknown"}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          hasChatAccess
                            ? "bg-rq-accent-soft text-rq-accent"
                            : "bg-rq-elevated text-rq-muted border border-rq-line"
                        }`}
                      >
                        {hasChatAccess ? `${u.chatRole || "user"}` : "No access"}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {u.chatRole === "super_admin" ? (
                        <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium bg-rq-accent-soft text-rq-accent">
                          Always on
                        </span>
                      ) : !hasChatAccess ? (
                        <span className="text-xs text-rq-muted">—</span>
                      ) : (
                        <button
                          type="button"
                          disabled={togglingDiagId === String(u._id)}
                          onClick={() => handleToggleDiagnostics(u)}
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
                            u.diagnosticsEnabled
                              ? "bg-rq-accent text-white hover:opacity-90"
                              : "bg-rq-elevated text-rq-muted border border-rq-line hover:text-rq-text"
                          } disabled:opacity-50`}
                        >
                          {togglingDiagId === String(u._id)
                            ? "Saving..."
                            : u.diagnosticsEnabled
                            ? "Enabled"
                            : "Off"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {!loading && !error && total > 0 && (
        <div className="px-5 py-2.5 border-t border-rq-line bg-rq-sidebar flex items-center justify-between text-xs text-rq-muted shrink-0">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-rq-line bg-rq-panel px-2.5 py-1 text-rq-text disabled:opacity-40 hover:bg-rq-hover transition"
            >
              <ChevronLeft size={14} />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-rq-line bg-rq-panel px-2.5 py-1 text-rq-text disabled:opacity-40 hover:bg-rq-hover transition"
            >
              <span>Next</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default GetAllUsers;
