import React, { useEffect, useState, useRef, useCallback, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { allUsersRoute, fetchingCurrentUserDetails, host } from '../utilis/APIRoutes';
import { io } from 'socket.io-client';
import Contacts from '../components/Contacts';
import Header from '../components/Header';
import Sidebar from "../components/Sidebar";
import logo_copy2 from "../utilis/Images/logo_copy2.png";
import Channels from '../components/Channels';
import Notes from '../components/Notes';

const ChatContainer = React.lazy(() => import('../components/ChatContainer'))
function Chat() {
  const socket = useRef();
  const navigate = useNavigate();
  const [contacts, setContacts] = useState([]);
  const [currentUser, setCurrentUser] = useState(undefined);
  const [currentChat, setCurrentChat] = useState(undefined);
  const [currentChannel, setCurrentChannel] = useState(undefined);
  const [notifications, setNotifications] = useState([]);
  const [showChat, setShowChat] = useState(false);
  const [showNote, setShowNote] = useState()
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [userDetails, setUserDetails] = useState();
  const [closeChatContainer, setCloseChatContainer] = useState()
  const [closeNoteContainer, setCloseNoteContainer] = useState()
  const [groupChats, setGroupChats] = useState([]);
  const [showChannel, setShowChannel] = useState(false)
  const [closeChannelContainer, setCloseChannelContainer] = useState()
  const [channels, setChannels] = useState([])

  useEffect(() => {
    const fetchCurrentUser = async () => {
      if (!localStorage.getItem('chat-app-user')) {
        navigate('/login');
      } else {
        const user = await JSON.parse(localStorage.getItem('chat-app-user'));
        setCurrentUser(user);
        // console.log("user", user);

      }
    };
    fetchCurrentUser();
  }, [navigate]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        if (currentUser) {
          const response = await axios.get(`${fetchingCurrentUserDetails}/${currentUser}`);
          setUserDetails(response.data.user);
        }
      } catch (error) {
        //console.log("error", error);
      }
    };
    fetchData()
  }, [currentUser]);
  useEffect(() => {
    if (currentUser && userDetails?.username) {
      if (!socket.current) {
        socket.current = io(host);
      }
      socket.current.emit('add-user', userDetails?.username);
      socket.current.on('getOnlineUsers', (res) => {
        // console.log("res", res);
        setOnlineUsers(res)
      });
    }
    return () => {
      if (socket.current) {
        socket.current.disconnect();
      }
    }
  }, [currentUser, userDetails]);

  useEffect(() => {
    const fetchContacts = async () => {
      if (currentUser) {
        try {
          const response = await axios.get(`${allUsersRoute}/${currentUser}`);
          setContacts(response.data);
        } catch (error) {
          //console.error('Error fetching contacts:', error);
        }
      }
    };
    fetchContacts();
  }, [currentUser]);


  const handleChatChange = (chat) => {
    setCurrentChat(chat);
  };

  const handleChangeChannel = (channel) => {
    setCurrentChat(channel)
  }
  useEffect(() => {
    if (socket.current) {
      socket.current.on("getNotification", (res) => {
        // Check if the notification is related to the current chat
        const isChatOpen = currentChat?.username === res.senderName;


        if (isChatOpen) {
          setNotifications(prev => [{ ...res, isRead: true }, ...prev]);
        } else {
          setNotifications(prev => [res, ...prev]);
        }
      });

    }
  }, [socket, currentChat?.username]);

  // handleShowChat function to toggle visibility of the channel
  const handleShowChat = () => {
    setShowChat((prev) => !prev);// Toggle the state of 'showChat' (show/hide the chat view)
    setShowChannel(false); // Hide the channel view by setting 'showChannel' to false
  };


  const handleShowNote = () => {
    setShowNote(!showNote)
  }
  // handleShowChannel function to toggle visibility of the channel
  const handleShowChannel = () => {
    setShowChannel((prev) => !prev);// Toggle the state of 'showChannel' (show/hide the channel view)
    setShowChat(false); // Hide the chat view by setting 'showChat' to false
  };
  const handleCloseChatContainer = () => {
    setCloseChatContainer(!closeChatContainer)
  }

  const handleCloseChannelContainer = () => {
    setCloseChannelContainer(!closeChannelContainer)
  }

  const handleCloseNoteContainer = () => {
    setCloseNoteContainer(!closeNoteContainer)
  }
  const markThisNotificationAsRead = useCallback((thisUserNotifications, notifications) => {
    const modifiedNotifications = notifications.map(el => {
      let notification;
      thisUserNotifications.forEach(n => {
        if (n.senderName === el.senderName) {
          notification = { ...n, isRead: true }
        } else {
          notification = el;
        }
      });
      return notification;
    });
    setNotifications(modifiedNotifications)
  }, []);



  return (
    <>
      <Header
        currentChat={currentChat}
        changeChat={handleChatChange}
        currentUser={currentUser}
        socket={socket}
        contacts={contacts}
        setCurrentChat={setCurrentChat}
        notifications={notifications}
        setNotifications={notifications}
        userDetails={userDetails
        } />

      <div className="flex h-screen w-full relative">
        <Sidebar
          handleShowChannel={handleShowChannel}
          setShowChat={setShowChat}
          setShowChannel={setShowChannel}
          handleShowChat={handleShowChat}
          handleShowNote={handleShowNote}
          showChat={showChat}
          showNote={showNote}
          showChannel={showChannel}
          currentUser={currentUser}
          userDetails={userDetails}
          contacts={contacts}
          channels={channels}
          closeChatContainer={closeChatContainer}
          handleCloseChatContainer={handleCloseChatContainer}
          groupChats={groupChats} setGroupChats={setGroupChats}
          closeChannelContainer={closeChannelContainer}
          handleCloseChannelContainer={handleCloseChannelContainer}
          handleCloseNoteContainer={handleCloseNoteContainer} />

        {/* <div className={`${showChat ? 'block' : 'hidden'} lg:block`}>
          <Contacts
            contacts={contacts}
            currentUser={currentUser}
            userDetails={userDetails}
            changeChat={handleChatChange}
            socket={socket}
            setContacts={setContacts}
            notifications={notifications}
            showChat={showChat}
            handleShowChat={handleShowChat}
            groupChats={groupChats}
            markThisNotificationAsRead={markThisNotificationAsRead}
            onlineUsers={onlineUsers}
          />
        </div> */}
        <div>

        </div>
        {/* <div className={`${showChat && !showChannel ? 'block' : 'hidden'}`}>
  <Contacts
    contacts={contacts}
    currentUser={currentUser}
    userDetails={userDetails}
    changeChat={handleChatChange}
    socket={socket}
    setContacts={setContacts}
    notifications={notifications}
    showChat={showChat}
    showChannel={showChannel}
    handleShowChat={handleShowChat}
    groupChats={groupChats}
    markThisNotificationAsRead={markThisNotificationAsRead}
    onlineUsers={onlineUsers}
  />
</div>
<div className={`${showChannel && !showChat ? 'block' : 'hidden'}`}>
  <Channels
    channels={channels}
    userDetails={userDetails}
    showChat={showChat}
    setShowChat={setShowChat}
    setShowChannel={setShowChannel}
    changeChannel={handleChangeChannel}
    socket={socket}
    setChannels={setChannels}
    currentChat={currentChat}
    showChannel={showChannel}
    handleShowChannel={handleShowChannel}
  />
</div> */}

        {showChat && (
          <div className="block">
            <Contacts
              contacts={contacts}
              currentUser={currentUser}
              currentChat={currentChat}
              userDetails={userDetails}
              changeChat={handleChatChange}
              socket={socket}
              setContacts={setContacts}
              notifications={notifications}
              setNotifications={setNotifications}
              showChat={showChat}
              handleShowChat={handleShowChat}
              groupChats={groupChats}
              markThisNotificationAsRead={markThisNotificationAsRead}
              onlineUsers={onlineUsers}
            />
          </div>
        )}
        {showChannel && (
          <div className="block">
            <Channels
              channels={channels}
              userDetails={userDetails}
              showChat={showChat}
              setShowChat={setShowChat}
              setShowChannel={setShowChannel}
              changeChannel={handleChangeChannel}
              socket={socket}
              setChannels={setChannels}
              currentChat={currentChat}
              showChannel={showChannel}
              handleShowChannel={handleShowChannel}
            />
          </div>
        )}
        {showNote && (
          <Notes showNote={showNote} userDetails={userDetails} currentUser={currentUser} />
        )}


        {!showNote && !showChat && !showChannel && currentChat === undefined ? (
          <div className="flex flex-col justify-center items-center xs:mt-16 sm:mt-0 xs:h-full sm:h-screen w-full text-darkSecondary shadow-lg">
            <div className="bg-opacity-70 backdrop-blur-lg rounded-lg p-8 xs:w-2/3 sm:w-2/3 xs:ml-10 md:ml-0">
              <div className="absolute z-[-1] justify-center items-center flex opacity-15 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
                <img className="h-60 w-30" src={logo_copy2} alt="" />
              </div>
              <div className="flex flex-col items-center justify-center text-center space-y-6 sm:space-y-8">
                <h1 className="md:text-4xl lg:text-3xl xs:text-3xl font-bold text-gray-500">
                  Welcome to Requin Chat Application
                </h1>
                <h3 className="flex justify-center items-center sm:mt-6 xs:ml-10 xs:text-xl sm:text-2xl text-lg text-gray-700 md:block xs:hidden">
                  Please select a chat to start messaging
                </h3>
                <h3 className="flex justify-center items-center sm:mt-6 xs:text-base sm:text-2xl text-lg text-grayAccent md:hidden xs:block">
                  Start messaging
                </h3>
              </div>
            </div>
            <div className="absolute inset-0 bg-gradient-to-br from-greenPrimary to-darkSecondary opacity-40 rounded-lg"></div>
          </div>
        ) : ( // Default case: Chat container
          <Suspense fallback={<div>Loading</div>}>
            <ChatContainer
              currentChat={currentChat}
              currentUser={currentUser}
              userDetails={userDetails}
              socket={socket}
              contacts={contacts}
              closeChatContainer={closeChatContainer}
              closeChannelContainer={closeChannelContainer}
              onlineUsers={onlineUsers}
            />
          </Suspense>
        )}

      </div>
    </>

  );
}

export default Chat;
