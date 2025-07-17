import React from 'react'
import { PiNotebookBold } from "react-icons/pi";

const ShowNotes = ({handleShowNote, handleCloseNoteContainer}) => {
  return (
    <div className="cursor-pointer flex flex-col gap-1" onClick={()=>{handleShowNote()
        handleCloseNoteContainer()
    }}>
        <button><PiNotebookBold fontSize="30px"/></button>
        <span className='text-black cursor-pointer self-center text-sm text-shadow-sm'>
            Notes
        </span>
    </div>
  )
}

export default ShowNotes