import React, { Suspense, lazy } from 'react';
import {BrowserRouter, Routes, Route} from "react-router-dom";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { hasActiveSession } from './utilis/authStorage';
import { Spinner } from './components/ui';

const Register = lazy(() => import('./pages/Register'));
const Login = lazy(() => import('./pages/Login'));
const Chat = lazy(() => import('./pages/Chat'));
const LandingPage = lazy(() => import('./pages/LandingPage'));
const Admin = lazy(() => import('./pages/AdminLandingpage'));
const GetAllUsers = lazy(() => import('./pages/GetAllUsers'));
const ChatHistory = lazy(() => import('./pages/ChatHistory'));
const ErrorRoute = lazy(() => import('./pages/ErrorRoute'));
const ProfileSettings = lazy(() => import('./components/ProfileSettings'));

function PageFallback() {
  return (
    <div className="rq-app flex h-screen w-full items-center justify-center">
      <Spinner size={26} />
    </div>
  );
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
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path='/register' element={<Register/>}/>
            {/* <Route path='/create-user' element={<CreateUser/>}/> */}
            <Route path='/get-all-users' element={<GetAllUsers/>}/>
            <Route path='/login' element={<Login/>}/>
            <Route path='/admin-panel' element={<Admin/>}/>
            <Route path='/get-chat-history' element={<ChatHistory/>}/>
            {/* <Route path='/channel' element={<CreateChannel/>}/> */}
            <Route path='/' element={<HomeRoute/>}/>
            <Route path='*' element={<ErrorRoute/>}/>
            <Route path='/profile-settings' element={<ProfileSettings/>}/>
          </Routes>
        </Suspense>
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
