import React, {useState, useEffect} from 'react';
import { ReactComponent as Logo } from "../utilis/Images/newLogo.svg";
import Notification from './Notification';
import { useCallback } from 'react';
import Search from './Search';
import Profile from '../pages/Profile';
import logo_copy2 from "../utilis/Images/logo_copy2.png";

const Header = ({currentChat, socket, contacts, currentUser, userDetails, changeChat}) => {
  const [notifications, setNotifications] = useState([]);
  
  const markAllNotificationsAsRead = useCallback((notifications) => {
    const mNotifications = notifications.map((n) => {
      return {...n, isRead: true};
    });

    setNotifications(mNotifications);
    }, [])

  useEffect(() => {
    if (socket.current) {
        socket.current.on("getNotification", (res) => {
            // Check if the notification is related to the current chat
            const isChatOpen = currentChat?.username === res.senderName;
            if (isChatOpen) {
                setNotifications(prev => [{...res, isRead: true}, ...prev]);
            } else {
                setNotifications(prev => [res, ...prev]);
            }
        });
    }

  // Cleanup function 
  return () => {
      if (socket.current) {
          socket.current.off("getNotification");
      }
  };
}, [socket, currentChat?.username]);

  
return (
    <div className='absolute h-16 top-0 left-0 sm:w-full xs:w-[92%] xs:ml-8 sm:ml-0 flex justify-between items-center bg-highlight z-40 px-4'>
      {/* Left Section */}
      
        <div className='flex items-center xs:ml-6 md:ml-0'>
          <div>
              <img src={logo_copy2} alt="Logo" className='h-12 w-24 ml-20'/>
          </div>
        </div>
      <Search contacts={contacts} changeChat={changeChat} currentUser={currentUser}/>

      {/* Right Section */}
      <div className='flex items-center md:space-x-4 space-x-1'>
        <Notification notifications={notifications} markAllNotificationsAsRead={markAllNotificationsAsRead} contacts={contacts} currentUser={currentUser} />
        <Profile currentUser={currentUser} userDetails={userDetails}/>
      </div>
    </div>
  );
}

export default Header;
