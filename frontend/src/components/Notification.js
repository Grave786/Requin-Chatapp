import React, {useEffect, useState, useRef} from 'react';
import { FaBell } from "react-icons/fa";
import { Modal, ModalBody, ModalHeader } from "reactstrap";
import { UnreadNotificationFunc } from '../utilis/UnreadNotification';
import moment from "moment";

const Notification = ({notifications, markAllNotificationsAsRead}) => {
  const [modal, setModal] = useState(false);
  const modalRef = useRef(null)

  const unreadNotification = UnreadNotificationFunc(notifications)

  const handleClickOutside = (event) => {
    if (modalRef.current && !modalRef.current.contains(event.target)) {
        setModal(false);
    }
  };
  
  useEffect(() => {
    if (modal) {
        document.addEventListener('mousedown', handleClickOutside);
    } else {
        document.removeEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [modal]);


  return (
    <>
    <div className='notification' ref={modalRef}>
        <button className='block text-complementary sm:py-1 xs:py-4' onClick={()=>setModal(!modal)}><FaBell className='xs:h-3 xs:w-3 sm:w-6 sm:h-6 md:w-4 md:h-4 lg:w-6 lg:h-6'/></button>
        {unreadNotification?.length === 0 ? null : (
          <span className="absolute top-[0.75rem] bg-slate-900 text-white text-xs rounded-full w-4 h-4 flex items-center justify-center">
            <span>{unreadNotification?.length}</span>
          </span>
        )}
<Modal isOpen={modal} className="h-full w-full">
  <div className="absolute xs:max-w-[55%] md:max-w-[20rem] lg:max-w-[20%] sm:max-w-[50%] sm:h-auto xs:h-28 p-4 bg-slate-300 lg:top-[-48rem] lg:left-[108rem] md:top-[-57rem] md:left-[34rem] sm:top-[-50rem] sm:left-[18rem] xs:top-[-35rem] xs:left-[10rem] transform -translate-x-1/2 -translate-y-1/2 rounded-lg shadow-lg">
    <ModalHeader className="text-2xl"> </ModalHeader>
    <ModalBody className="grid gap-4">
      <div className="flex flex-col sm:gap-3 xs:gap-0 sm:flex-row justify-between">
        <p><span className="font-bold text-black" style={{ WebkitTextStroke: '1px black' }}>Notifications</span></p>
        <p>
          {notifications && notifications.length > 0 && (
            <span
              className="font-normal text-black cursor-pointer"
              onClick={() => markAllNotificationsAsRead(notifications)}
            >
              Mark All as Read
            </span>
          )}
        </p>
      </div>
      <div className="grid gap-2">
        {unreadNotification?.length === 0 ? (
          <span>No notifications yet....</span>
        ) : (
          unreadNotification && unreadNotification.map((n, i) => (
            <div key={i} className="cursor-pointer flex flex-col sm:flex-row justify-between items-start sm:items-center">
              <span className="text-slate-800">{`${n.senderName}`}<span className="text-black p-2">{n.msg === "undefined" ? "file received" : n.msg}</span></span>
              <span className="text-sm text-gray-500">{moment(n.date).calendar()}</span>
            </div>
          ))
        )}
      </div>
    </ModalBody>
  </div>
</Modal>
</div>
</>   
  )
}

export default Notification
