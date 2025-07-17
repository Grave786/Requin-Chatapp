import React, { useEffect, useState } from 'react';
import { AiOutlineDoubleLeft } from "react-icons/ai";
import Logout from './Logout';
import { useNavigate } from 'react-router-dom';
import ShowChat from './ShowChat';
import SharedFiles from './SharedFiles';
import GroupChatModal from './GroupChatModal';
import ShowChannel from './ShowChannel';
import ShowNotes from './ShowNotes';

const Sidebar = ({ showChannel, setShowChat, setShowChannel, showChat, currentUser, contacts, userDetails, handleCloseChatContainer, groupChats, handleCloseChannelContainer, handleCloseNoteContainer, handleShowNote }) => {

  const [role, setRole] = useState("");

  useEffect(() => {
    if (userDetails && userDetails.role) {
      setRole(userDetails.role);
    }
  }, [userDetails]);

  const handleShowChat = () => {
    setShowChat(true)
    setShowChannel(false)
  }

  const handleShowChannel = () => {
    setShowChat(false)
    setShowChannel(true)
  }
  const navigate = useNavigate()
  return (
    <div className='sm:h-screen xs:h-full w-14 md:w-14 fixed top-0 left-0 bg-white shadow-inner text-greenAccent flex flex-col items-center py-2 z-50'>
      <Logout />
      <div className='flex flex-col items-center gap-10 flex-grow mt-4 '>
        <SharedFiles currentUser={currentUser} userDetails={userDetails} contacts={contacts} />
        <ShowChat handleShowChat={handleShowChat} showChat={showChat} handleCloseChatContainer={handleCloseChatContainer} />
        <GroupChatModal userDetails={userDetails} />
        <ShowNotes handleCloseNoteContainer={handleCloseNoteContainer} handleShowNote={handleShowNote} />
        {/* <div className='flex flex-col gap-1'>
        <SlCalender className='h-8 w-8 text-black ml-2'/>
        <span className='ml-1 text-black text-xs font-semibold'>
            Calender
        </span>
        </div> */}
        <ShowChannel handleShowChannel={handleShowChannel} showChannel={showChannel} handleCloseChannelContainer={handleCloseChannelContainer} />
      </div>
      {/* Icon with Tooltip */}
      <div className={`relative group mb-3 ${role === "admin" ? 'block' : 'hidden'}`}>
        <AiOutlineDoubleLeft fontSize="40px" className='text-textColor font-bold' onClick={() => navigate("/admin-panel")} />
        <span className="absolute left-12 bottom-1/2 transform translate-y-1/2 px-2 py-1 text-xs text-white bg-gray-700 rounded-md opacity-0 group-hover:opacity-100 transition-opacity duration-200">
          Admin Panel
        </span>
      </div>
    </div>
  );
};

export default Sidebar;
