import React, { Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import axios from "axios";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { getStoredUser, hasActiveSession } from './utilis/authStorage';
import { fetchingCurrentUserDetails } from './utilis/APIRoutes';
import lazyWithRetry from './utilis/lazyWithRetry';
import { Spinner } from './components/ui';

const Login = lazyWithRetry(() => import('./pages/Login'));
const Chat = lazyWithRetry(() => import('./pages/Chat'));
const LandingPage = lazyWithRetry(() => import('./pages/LandingPage'));
const Admin = lazyWithRetry(() => import('./pages/AdminLandingpage'));
const GetAllUsers = lazyWithRetry(() => import('./pages/GetAllUsers'));
const ChatHistory = lazyWithRetry(() => import('./pages/ChatHistory'));
const ErrorRoute = lazyWithRetry(() => import('./pages/ErrorRoute'));
const ProfileSettings = lazyWithRetry(() => import('./components/ProfileSettings'));

class ChunkErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  handleReload = () => {
    try {
      sessionStorage.removeItem("rq-chunk-reload-attempted");
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="rq-app flex h-screen w-full items-center justify-center p-6">
          <div className="max-w-sm w-full rounded-2xl border border-rq-line bg-rq-panel p-6 text-center shadow-lg space-y-4">
            <h2 className="text-lg font-semibold text-rq-text">
              A new version is available
            </h2>
            <p className="text-sm text-rq-muted">
              Please reload the page to load the latest update.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full rounded-xl bg-rq-accent px-4 py-2.5 text-sm font-medium text-white hover:opacity-90 transition"
            >
              Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function PageFallback() {
  return (
    <div className="rq-app flex h-screen w-full items-center justify-center">
      <Spinner size={26} />
    </div>
  );
}

function ProtectedAdminRoute({ children }) {
  const [status, setStatus] = useState("checking");

  useEffect(() => {
    let cancelled = false;
    if (!hasActiveSession()) {
      setStatus("unauthenticated");
      return;
    }
    const stored = getStoredUser();
    let userId = null;
    try {
      const parsed = stored ? JSON.parse(stored) : null;
      userId = parsed?._id || parsed;
    } catch {
      userId = stored || null;
    }
    if (!userId) {
      setStatus("unauthenticated");
      return;
    }
    axios
      .get(`${fetchingCurrentUserDetails}/${userId}`)
      .then((res) => {
        if (cancelled) return;
        const u = res.data?.user;
        const perms = Array.isArray(u?.permissions) ? u.permissions : [];
        const allowed =
          u?.role === "admin" ||
          u?.appRole === "admin" ||
          u?.appRole === "super_admin" ||
          u?.globalRole === "super_admin" ||
          perms.includes("*") ||
          perms.includes("chat:users:view");
        setStatus(allowed ? "allowed" : "forbidden");
      })
      .catch(() => {
        if (!cancelled) setStatus("forbidden");
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (status === "checking") return <PageFallback />;
  if (status === "unauthenticated") return <Navigate to="/login" replace />;
  if (status === "forbidden") return <Navigate to="/" replace />;
  return children;
}

function HomeRoute() {
  if (!hasActiveSession()) {
    try {
      const search = window.location.search || "";
      if (search.includes("notifType=") && search.includes("notifConv=")) {
        sessionStorage.setItem("rq-pending-notif", search);
      }
    } catch {
      // ignore storage errors
    }
    return <LandingPage />;
  }
  return <Chat />;
}

function App() {
  return (
    <BrowserRouter>
    <div className='bg-[#7091E6] w-[100%] h-screen fixed blur-[100px] z-[-1]'></div>
      <div className='bg-[#EDE8F5] w-[100%] h-screen fixed blur-[150px] z-[-1]'></div>
        <ChunkErrorBoundary>
          <Suspense fallback={<PageFallback />}>
            <Routes>
              <Route path='/register' element={<Navigate to="/login" replace />}/>
              <Route path='/get-all-users' element={<ProtectedAdminRoute><GetAllUsers/></ProtectedAdminRoute>}/>
              <Route path='/login' element={<Login/>}/>
              <Route path='/admin-panel' element={<ProtectedAdminRoute><Admin/></ProtectedAdminRoute>}/>
              <Route path='/get-chat-history' element={<ProtectedAdminRoute><ChatHistory/></ProtectedAdminRoute>}/>
              {/* <Route path='/channel' element={<CreateChannel/>}/> */}
              <Route path='/' element={<HomeRoute/>}/>
              <Route path='*' element={<ErrorRoute/>}/>
              <Route path='/profile-settings' element={<ProfileSettings/>}/>
            </Routes>
          </Suspense>
        </ChunkErrorBoundary>
        <ToastContainer
          limit={3}
          autoClose={3500}
          newestOnTop
          position="bottom-right"
          closeOnClick
          pauseOnHover
        />
    </BrowserRouter>
  )
}

export default App
