import React, {useState, useEffect} from 'react';
import {BrowserRouter, Routes, Route} from "react-router-dom";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import Register from './pages/Register';
import Login from './pages/Login';
import Chat from './pages/Chat';
import LandingPage from './pages/LandingPage';
import { hasActiveSession } from './utilis/authStorage';
import Admin from './pages/AdminLandingpage';
import CreateUser from './pages/CreateUser';
import GetAllUsers from './pages/GetAllUsers';
import ChatHistory from './pages/ChatHistory';
import ErrorRoute from './pages/ErrorRoute';
import ProfileSettings from './components/ProfileSettings';
import CreateChannel from './components/AddChannel';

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
