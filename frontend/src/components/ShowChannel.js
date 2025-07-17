import React from 'react'
import { PiHashFill } from 'react-icons/pi'

const ShowChannel = ({handleShowChannel,handleCloseChannelContainer}) => {
  return (
    <div className="cursor-pointer flex flex-col gap-1" onClick={()=>{handleShowChannel()
        handleCloseChannelContainer()
    }}>
      <button className="text-black ml-3">
        <PiHashFill fontSize="30px"/>
      </button >
          <span className='text-black cursor-pointer self-center text-xs text-shadow-sm'>
            Channels
        </span>
    </div>
  )
}

export default ShowChannel
