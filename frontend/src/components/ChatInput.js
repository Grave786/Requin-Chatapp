import React, { useState, useEffect, useRef } from "react";
import { BsEmojiSmileFill } from "react-icons/bs";
import { IoMdSend, IoIosMic } from "react-icons/io";
import { FaFile } from "react-icons/fa";
import { BsPaperclip } from "react-icons/bs";
import { MdInsertPhoto } from "react-icons/md";
import { IoSend } from "react-icons/io5";
import { Modal, ModalBody, ModalHeader } from "reactstrap";
import EmojiPicker from "emoji-picker-react";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import ReadableBytes from "../utilis/ReadableBytes";
import VoiceRecorder from "./VoiceRecorder";

const ChatInput = ({ currentChat,handleSendMsg, handleSendFile, handleAudioFile,handleChannelMsg, handleChannelFile, handleChannelAudio }) => {
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [msg, setMsg] = useState("");
  const [file, setFile] = useState(null);
  const [modal, setModal] = useState(false);
  const [handleMic, setHandleMic] = useState(false);
  const [audioUrl, setAudioUrl] = useState(null);
  const [grpMsgs, setGrpMsgs] = useState("");
  const modalRef = useRef(null);

  const allowedTypes = ["image/jpeg","image/png", "image/jpg","application/pdf","video/mp4","audio/mpeg","audio/wav"];
  
  const handleClickOutside = (event) => {
    if (modalRef.current && !modalRef.current.contains(event.target)) {
      setModal(false);
    }
  };

  useEffect(() => {
    if (modal) {
      document.addEventListener("mousedown", handleClickOutside);
    } else {
      document.removeEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [modal]);

  const handleFileChange = (event) => {
    event.preventDefault();
    const selectedFile = event.target.files[0];
    if (allowedTypes.includes(selectedFile.type)) {
      setFile(selectedFile);
    } else {
      alert("Invalid file type. Only images and PDFs are allowed.");
    }
  };

  const handleEmojiPickerHideShow = () => {
    setShowEmojiPicker(!showEmojiPicker);
  };

  const handleEmojiClick = (event, emoji) => {
    setMsg((prevMsg) => prevMsg + event.emoji);
  };

 // Message handling logic based on current chat type
const sendChat = (event) => {
  event.preventDefault();

  if (msg.length > 0) {
    if (currentChat.isGroupChat) {
      // If it's a group chat, use handleSendMsg
      handleSendMsg(msg);
    } else if (currentChat.isChannel) {
      // If it's a channel, use handleChannelMsg
      handleChannelMsg(msg);
    } else {
      // Default: use handleSendMsg for one-to-one chat
      handleSendMsg(msg);
    }
    setMsg(""); // Clear the input field
  }
};

// const sendFile = () => {
//     if (file) {
//       handleSendFile(file);
//       setFile(null);
//     }
//     setModal(false);
//   };

const sendFile =()=>{
  if (file) {
    if(currentChat.isGroupChat){   
      handleSendFile(file);
}else if(currentChat.isChannel){
  handleChannelFile(file);
}else{
  handleSendFile(file);
}
setFile(null);
}
setModal(false);
}
  // const audioFile = () => {
  //   if (audioUrl) {
  //     handleAudioFile(audioUrl);
  //   }
  //   setAudioUrl("");
  //   closeRecordModel();
  // };

  const audioFile = () =>{
    if (audioUrl) {
      if (currentChat.isGroupChat) {
        handleAudioFile(audioUrl);
      } else if (currentChat.isChannel) {
        handleChannelAudio(audioUrl);
      } else {
        handleAudioFile(audioUrl);
      }
    }
    setAudioUrl("");
    closeRecordModel();
  }
  const closeRecordModel = () => {
    setHandleMic(false);
  };

  const addAudioElement = (blobURL) => {
    setAudioUrl(blobURL);
  };

  return (
    <>
       <div className="flex flex-row items-center p-2 bg-accent relative">
        <div className="flex items-center gap-2 flex-grow ml-2">
        <div className="relative xs:ml-10 sm:ml-8 md:ml-0">
            <BsEmojiSmileFill
              className="text-[#fff44f] cursor-pointer md:text-3xl xs:text-xl"
              onClick={handleEmojiPickerHideShow}
            />
            {showEmojiPicker && (
              <div className="absolute top-[-500px] sm:top-[-470px] bg-[#080420] shadow-lg border-spacing-1 z-50">
                <EmojiPicker onEmojiClick={handleEmojiClick} />
              </div>
            )}
          </div>
          <div className="relative xs:ml-2 md:ml-0">
            <button
              className="text-blue-600 hover:text-blue-800 md:text-3xl xs:text-xl"
              onClick={() => setModal(!modal)}
            >
           <BsPaperclip style={{ fontWeight: "bold", color: "#fff" }} />
            </button>
            <Modal isOpen={modal}>
              <div ref={modalRef}>
                {file ? (
                  <>
                    <div className="md:w-72 w-[12rem]  bg-accent text-accentText p-4 relative md:top-[-260px] top-[-260px] md:left-[30rem] left-[12rem] transform -translate-x-1/2 rounded-lg shadow-lg">
                      <ModalHeader className="text-2xl">Selected File</ModalHeader>
                        <ModalBody className="flex flex-col gap-4">
                        <p>
                          <span className="font-bold text-greenPrimary">File Name:</span>
                          {file.name}
                        </p>
                        <p>
                          <span className="font-bold text-greenPrimary">File Size:</span>
                          {ReadableBytes(file.size)}
                        </p>
                        <button
                          className="bg-transparent text-greenAccent hover:text-greenPrimary flex items-center ml-auto"
                          onClick={sendFile}
                          type="button"
                        >
                          <IoSend size="1.4rem" />
                        </button>
                      </ModalBody>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="md:w-72 w-[10rem] text-greenAccent bg-accent text-accentText p-4 absolute md:top-[-200px] top-[-180px] md:left-[30rem] left-[12rem] transform -translate-x-1/2 rounded-lg shadow-lg">
                      <ModalHeader>Select File:</ModalHeader>
                      <ModalBody className="flex flex-col gap-4">
                        <input
                          type="file"
                          accept=".pdf, .txt"
                          id="uploadIcon"
                          className="hidden"
                          onChange={handleFileChange}
                        />
                        <label htmlFor="uploadIcon"className="flex items-center gap-2 cursor-pointer">
                          <FaFile className="text-greenPrimary" /> Document
                        </label>
                        <input
                          type="file"
                          accept=".jpg, .jpeg, .png"
                          id="photos"
                          className="hidden"
                          onChange={handleFileChange}
                        />
                        <label htmlFor="photos"className="flex items-center gap-2 cursor-pointer">
                          <MdInsertPhoto className="text-greenPrimary" /> Photos
                        </label>
                      </ModalBody>
                    </div>
                  </>
                )}
              </div>
            </Modal>
          </div>
        </div>
        <form
          className="flex items-center bg-[#ffffff34] md:mx-3 xs:mx-0 md:px-4 xs:px-1 md:py-2 py-0 rounded-full md:w-full sm:w-auto xs:w-40 xs:mr-9 sm:mr-0"
          onSubmit={sendChat}
        >
          <input
            type="text"
            placeholder="Type your message....."
            value={msg}
            onChange={(e) => {
              setMsg(e.target.value);
              setGrpMsgs(e.target.value)
            }}
             className="flex-grow bg-transparent text-white border-none md:px-1 xs:px-1 md:py-2 py-1 sm:text-lg xs:text-xs placeholder-white focus:outline-none"
          />
          <button
            type="submit"
            className="bg-gray-200 md:p-2 p-1 rounded-full flex items-center justify-center md:ml-2 sm:ml-0"
          >
            {msg.length > 0 ? (
              <IoMdSend className="text-white text-2xl" />
            ) : (
              <IoIosMic
                className="text-red-600 text-2xl"
                onClick={() => setHandleMic(true)}
              />
            )}
          </button>
        </form>
        <VoiceRecorder
          handleMic={handleMic}
          closeRecordModel={closeRecordModel}
          addAudioElement={addAudioElement}
          audioFile={audioFile}
        />
        <ToastContainer />
      </div>
    </>
  );
};

export default ChatInput;
