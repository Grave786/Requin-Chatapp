import React from 'react'
import { BsChatLeftFill } from "react-icons/bs";

const ShowChat = ({handleShowChat, handleCloseChatContainer}) => {
  return (
    <div className="cursor-pointer flex flex-col gap-1" onClick={()=>{handleShowChat()
      handleCloseChatContainer()
    }}>
      <button className="text-black ml-1">
        <BsChatLeftFill fontSize="30px" />
      </button>
        <span className='text-black cursor-pointer self-center text-sm text-shadow-sm'>
            Chats
        </span>
    </div>
  )
}

export default ShowChat