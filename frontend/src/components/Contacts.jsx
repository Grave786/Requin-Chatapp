import React, { useState, useEffect, useCallback } from "react";
import { allGroupRoute } from "../utilis/APIRoutes";
import { UnreadNotificationFunc } from "../utilis/UnreadNotification";
import axios from "axios";
import { CgProfile } from "react-icons/cg";
import { FaAngleDown } from "react-icons/fa";
import { FaAngleRight } from "react-icons/fa";

const Contacts = ({
  contacts,
  showChannel,
  currentUser,
  userDetails,
  changeChat,
  onlineUsers,
  notifications,
  showChat,
  handleShowChat,
  markThisNotificationAsRead,
}) => {
  const [currentUserName, setCurrentUserName] = useState("");
  const [currentSelected, setCurrentSelected] = useState(null);
  const [sortedContacts, setSortedContacts] = useState([]);
  const [currentSelectedGroup, setCurrentSelectedGroup] = useState(null);
  const UnreadNotifications = UnreadNotificationFunc(notifications);
  const [groupChats, setGroupChats] = useState([]);
  const [openContacts, setOpenContacts] = useState(true);
  const [openGroups, setOpenGroups] = useState(true);


  useEffect(() => {
    if (currentUser) {
      setCurrentUserName(userDetails?.username);
    }
  }, [currentUser, userDetails]);

  const getLastMessageTime = (contact) => {
    const userNotifications = UnreadNotifications.filter(
      (n) => n.senderName === contact.username
    );
    if (userNotifications.length > 0) {
      return new Date(
        userNotifications[userNotifications.length - 1]?.date || 0
      ).getTime();
    }
    const latestMessage = contact.messages?.[contact.messages.length - 1];
    return latestMessage ? new Date(latestMessage).getTime() : 0;
  };

  useEffect(() => {
    const sorted = contacts.users
      ?.slice()
      .sort((a, b) => getLastMessageTime(b) - getLastMessageTime(a));

    if (JSON.stringify(sorted) !== JSON.stringify(sortedContacts)) {
      setSortedContacts(sorted);
    }
  }, [contacts?.users, notifications]);

  const handleChangeCurrentChat = (index, contact) => {
    setCurrentSelected(index);
    setCurrentSelectedGroup("");
    changeChat(contact);
  };


  const handleChangeGroupChat = (index, group) => {
    setCurrentSelectedGroup(index);
    setCurrentSelected("");
    changeChat(group);
    handleShowChat();
  };

  const fetchGroups = useCallback(async () => {
    if (!currentUser) {
      return;
    }
    try {
      const response = await axios.get(`${allGroupRoute}/${currentUser}`);
      const userGroups = response.data.chat.filter((group) =>
        group.users.some((user) => user.userId?._id === currentUser)
      );

      const sortedUserGroups = userGroups.sort((a, b) => {
        return new Date(b.createdAt) - new Date(a.createdAt);
      });

      if (sortedUserGroups.every((group) => group.chatName)) {
        setGroupChats(sortedUserGroups);
      }
    } catch (error) {
      console.error("Error fetching groups:", error);
    }
  }, [currentUser, setGroupChats]);

  useEffect(() => {
    fetchGroups();

    const interval = setInterval(() => {
      fetchGroups();
    }, 1000);

    return () => clearInterval(interval);
  }, [fetchGroups]);


  return (
    // <div
    //   className={`lg:relative absolute md:ml-[3rem] ml-14 inset-0 bg-card bg-gray-200 text-foreground text-gray-800 h-screen w-auto z-20 md:w-auto lg:w-60 transition-transform transform pt-[4.3rem] overflow-y-auto hide-scrollbar ${showChat ? 'translate-x-0' : '-translate-x-full'
    //     } lg:translate-x-0 flex flex-col shadow-lg `}
    // >

    //   <h2 onClick={() => setOpenContacts(!openContacts)} className="text-lg items-center  font-semibold flex gap-4 text-gray-700 p-1 ml-8 cursor-pointer">
    //     <div>Contact</div>
    //     <div className="text-base font-thin">{openContacts ? <FaAngleDown /> : <FaAngleRight />}</div>
    //   </h2>


    //   {/* Display Sorted Contacts (One-on-One) */}

    //   {openContacts && <ul className="space-y-1">
    //     {sortedContacts?.map((contact, index) => {
    //       const thisUserNotifications = UnreadNotifications?.filter(
    //         (n) => n.senderName === contact.username
    //       );

    //       return (
    //         <div
    //           key={contact._id}
    //           onClick={() => {
    //             if (thisUserNotifications?.length !== 0) {
    //               markThisNotificationAsRead(
    //                 thisUserNotifications,
    //                 notifications
    //               );
    //             }
    //           }}
    //         >
    //           <div onClick={() => handleShowChat()}>
    //             <li
    //               key={contact._id}
    //               className={`flex items-center w-auto md:w-full py-2 cursor-pointer transition-all duration-300 ease-in-out ${index === currentSelected ? 'bg-blue-500 text-gray-100' : ''} border-b-2 border-gray-300`}
    //               onClick={() => handleChangeCurrentChat(index, contact)}
    //             >
    //               <div className='flex flex-col items-start'>
    //                 <div className='flex flex-row items-center justify-between w-full'>
    //                   <div className='flex flex-row items-center gap-2 pl-6'>
    //                     <div className='relative flex items-center gap-1 pl-1'>
    //                       {contact?.profilePicture ? (
    //                         <img
    //                           src={contact?.profilePicture}
    //                           alt="ProfilePicture"
    //                           className='w-10 h-10 rounded-full border-4 border-white'
    //                         />
    //                       ) : (
    //                         <CgProfile size={"1.5rem"} className='text-gray-800 opacity-70' />
    //                       )}
    //                       <span className={`absolute bottom-0 right-0 rounded-full h-3 w-3 mt-0 ${onlineUsers?.some((user) => user?.userId === contact.username)
    //                         ? 'bg-green-500'
    //                         : ''
    //                         }`}></span>
    //                     </div>
    //                     <div className='flex items-center gap-1'>
    //                       <span className="ml-2 text-sm">{contact.username.charAt(0).toUpperCase() + contact.username.slice(1)}</span>
    //                     </div>
    //                   </div>

    //                   {thisUserNotifications?.length > 0 && (
    //                     <span className="bg-textColor text-[#666362] text-xs font-bold rounded-full w-4 ml-14 flex items-center justify-center">
    //                       {thisUserNotifications.length}
    //                     </span>
    //                   )}
    //                 </div>
    //                 <div className='ml-20 text-xs text-grayAccent pl-1'>
    //                   {thisUserNotifications.map((msg, i) => {
    //                     if (i === thisUserNotifications.length - 1) {
    //                       return <span key={i}>{thisUserNotifications[thisUserNotifications.length - 1].msg}</span>;
    //                     }
    //                     return null;
    //                   })}
    //                 </div>
    //               </div>
    //             </li>
    //           </div>
    //         </div>
    //       );
    //     })}
    //   </ul>}

    //   {/* Display Group Chats */}
    //   <h2
    //     onClick={() => setOpenGroups(!openGroups)}
    //     className="text-2xl items-center font-semibold flex gap-4 text-gray-700 p-1 ml-8 cursor-pointer"
    //   >
    //     <div>Groups</div>
    //     <div className="text-base font-thin">
    //       {openGroups ? <FaAngleDown /> : <FaAngleRight />}
    //     </div>
    //   </h2>

    //   {openGroups && (
    //     <ul className="space-y-1">
    //       {groupChats?.map((group, index) => {
    //         return (
    //           <div
    //             key={group._id}
    //             onClick={() => handleShowChat()}
    //           >
    //             <li
    //               className={`flex items-center w-auto md:w-full py-3 cursor-pointer transition-all duration-300 ease-in-out ${index === currentSelectedGroup ? 'bg-[#76abff] text-black' : ''} border-b-2 border-gray-300`}
    //               onClick={() => handleChangeGroupChat(index, group)}
    //             >
    //               <div className='flex flex-col items-start gap-0'>
    //                 <div className='flex flex-row items-center justify-between w-full'>
    //                   <div className='flex flex-row items-center gap-2 pl-6'>
    //                     <div className='relative flex items-center gap-1 pl-1'>
    //                       {group.profilePic ? (
    //                         <img
    //                           src={group.profilePic}
    //                           alt="Group Profile Picture"
    //                           className='w-10 h-10 rounded-full border-4 border-white'
    //                         />
    //                       ) : (
    //                         <CgProfile size={"1.5rem"} className='text-gray-800 opacity-70' />
    //                       )}
    //                     </div>
    //                     <div className='flex items-center gap-1'>
    //                       <span className="ml-2 text-base">{group.chatName}</span>
    //                     </div>
    //                   </div>
    //                 </div>
    //               </div>
    //             </li>
    //           </div>
    //         );
    //       })}
    //     </ul>
    //   )}


    // </div>

    // <div className="absolute inset-0 bg-gray-100 text-gray-800 h-screen w-72 pt-16 overflow-y-auto hide-scrollbar">
    <div
      className={`lg:relative absolute md:ml-[3rem] ml-14 inset-0 bg-card geist bg-[#202731] text-foreground text-gray-800 h-screen w-auto z-20 md:w-auto transition-transform transform pt-[4.3rem] overflow-y-auto hide-scrollbar ${showChat && !showChannel ? 'translate-x-0' : '-translate-x-full'
        } lg:translate-x-0 flex flex-col shadow-lg `}
    >
      {/* Contacts Section */}
      <div className="mb-6">
        <h2
          onClick={() => setOpenContacts(!openContacts)}
          className="text-sm font-bold flex items-center gap-2 px-6 py-3 bg-[#202731] cursor-pointer text-white hover:bg-[#2f3947]"
        >
          <span>Contacts</span>
          {/* {openContacts ? (
            <FaAngleDown className="text-gray-500" />
          ) : (
            <FaAngleRight className="text-gray-500" />
          )} */}
        </h2>

        {openContacts && (
          <ul className="space-y-1 px-4 py-2">
            {sortedContacts?.map((contact, index) => {
              const thisUserNotifications = UnreadNotifications?.filter(
                (n) => n.senderName === contact.username
              );

              return (
                <li
                  key={contact._id}
                  className={`flex items-center gap-3 px-3 py-1 text-white rounded-md transition-all cursor-pointer ${index === currentSelected
                    ? 'bg-accent'
                    : 'bg-[#202731] hover:bg-[#2f3947]'
        
                    }`}
                  onClick={() => {
                    if (thisUserNotifications?.length !== 0) {
                      markThisNotificationAsRead(thisUserNotifications, notifications);
                    }
                    setCurrentSelected(index);
                    handleChangeCurrentChat(index, contact);
                    handleShowChat();
                  }}
                >
                  {/* Profile Image */}
                  <div className="relative flex-shrink-0">
                    {contact?.profilePicture ? (
                      <img
                        src={contact?.profilePicture}
                        alt="Profile"
                        className="w-10 h-10 rounded-full border border-gray-300"
                      />
                    ) : (
                      <CgProfile size={30} className="text-gray-500" />
                    )}
                    <span
                      className={`absolute bottom-0 right-0 h-3 w-3 rounded-full ${onlineUsers?.some(
                        (user) => user?.userId === contact.username
                      )
                        ? 'bg-green-500'
                        : 'bg-gray-400'
                        }`}
                    ></span>
                  </div>

                  {/* Contact Details */}
                  <div className="flex-1">
                    <div className="flex justify-between items-center">
                      <span className="text-sm font-medium">
                        {contact.username}
                      </span>
                      {thisUserNotifications?.length > 0 && (
                        <span className="text-xs font-semibold text-blue-600 bg-blue-100 px-2 py-1 rounded-full">
                          {thisUserNotifications.length}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-500 truncate">
                      {thisUserNotifications[
                        thisUserNotifications.length - 1
                      ]?.msg}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Groups Section */}
      <div className="mb-6">
        <h2
          onClick={() => setOpenGroups(!openGroups)}
          className="text-sm font-bold flex items-center gap-2 px-6 py-3 bg-[#202731] cursor-pointer text-white hover:bg-[#2f3947]"
        >
          <span>Groups</span>
          {openGroups ? (
            <FaAngleDown className="text-gray-500" />
          ) : (
            <FaAngleRight className="text-gray-500" />
          )}
        </h2>

        {openGroups && (
          <ul className="space-y-1 px-4 py-2">
            {groupChats?.map((group, index) => (
              <li
                key={group._id}
                className={`flex items-center gap-3 px-3 py-1 text-white rounded-md transition-all cursor-pointer ${index === currentSelectedGroup
                  ? 'bg-accent'
                  : 'bg-[#202731] hover:bg-[#2f3947]'
                  }`}
                onClick={() => {
                  setCurrentSelectedGroup(index);
                  handleChangeGroupChat(index, group);
                  // handleShowChat();
                }}
              >
                <div className="relative flex-shrink-0">
                  {group.profilePic ? (
                    <img
                      src={group.profilePic}
                      alt="Group"
                      className="w-10 h-10 rounded-full border border-gray-300"
                    />
                  ) : (
                    <CgProfile size={30} className="text-gray-500" />
                  )}
                </div>
                <div className="flex-1">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-medium">{group.chatName}</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
     </div>
);
};

export default Contacts;
