import React, { useState, useEffect, lazy, Suspense } from 'react';
import axios from 'axios';
import { PiFilesBold } from "react-icons/pi";
import { getAllMessageHistory } from '../utilis/APIRoutes';
import { MdPhotoLibrary } from "react-icons/md";
import { MdOutlineFileDownload } from "react-icons/md";
import ProfilePopup from './ProfilePopup';
import { CgProfile } from "react-icons/cg";
import { MdViewList } from "react-icons/md";
import { HiViewGrid } from "react-icons/hi";
import ReadableBytes from '../utilis/ReadableBytes';
import { Worker } from '@react-pdf-viewer/core';
import { GrDocumentPdf } from "react-icons/gr";
import PreviewPdf from "./PreviewPdf";
import { RxCross2 } from "react-icons/rx";
import '@react-pdf-viewer/core/lib/styles/index.css';
import '@react-pdf-viewer/thumbnail/lib/styles/index.css';
import PreviewImages from './PreviewImages';
import PdfThumbnail from './PdfThumbnail';
const LazyViewer = lazy(() => import('@react-pdf-viewer/core').then(module => ({ default: module.Viewer })));

const SharedFiles = ({ currentUser, contacts, userDetails }) => {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [openMedia, setOpenMedia] = useState(true);
  const [openDocs, setOpenDocs] = useState(false);
  const [openSend, setOpenSend] = useState(true);
  const [openReceived, setOpenReceived] = useState(true);
  const [selectedMessageId, setSelectedMessageId] = useState(null);
  const [selectedUser, setSelectedUser] = useState(null);
  const [showPopUp, setShowPopUp] = useState(false);
  const [ListView, setListView] = useState(false);
  const [selectedValue, setSelectedValue] = useState("All");
  const [pdfs, setPdfs] = useState([]);
  const [images, setImages] = useState([]);
  const [voiceRecordings, setVoiceRecordings] = useState([]);
  const [openPdfFile, setOpenPdfFile] = useState(false);
  const [openImgFile, setOpenImgFile] = useState(false)
  const [msgId, setMsgId] = useState(undefined);
  const [singleChatMessages, setSingleChatMessages] = useState([]); // Single chat only
  const [groupChatMessages, setGroupChatMessages] = useState([]); // Group chat only

  
  useEffect(() => {
  let interval;

  const fetchAllMsgs = async () => {
    if (currentUser) {
      try {
        const response = await axios.get(`${getAllMessageHistory}`);
        const allMessages = response.data.data;

        // Filtering group messages (more than 2 users)
        const groupMsgs = allMessages.filter((msg) => msg.users.length > 2);
        setGroupChatMessages(groupMsgs);

        // Filtering direct messages (exactly 2 users)
        const directMsgs = allMessages.filter((msg) => msg.users.length === 2);
        setSingleChatMessages(directMsgs);

        setMessages(allMessages);
      } catch (error) {
        console.error("Error fetching messages", error);
      }
    }
  };

  if (currentUser) {
    // Initial fetch
    fetchAllMsgs();

    // Polling every 5 seconds
    interval = setInterval(fetchAllMsgs, 1000);
  }

  return () => {
    // Cleanup interval on component unmount
    clearInterval(interval);
  };
}, [currentUser]);


  useEffect(() => {
    const filterMessagesByType = () => {
      const allMessages = [...singleChatMessages, ...groupChatMessages];

      // console.log("All Messages:", allMessages);
      
      const filteredPdfs = allMessages.filter((msg) =>
        msg.message.text?.endsWith(".pdf")
      );
      setPdfs(filteredPdfs);
  
      const filteredImages = allMessages.filter(
        (msg) =>
          msg.message.text?.startsWith("https") &&
          (msg.message.text?.endsWith(".jpg") || msg.message.text?.endsWith(".png"))
      );
      setImages(filteredImages);
  
      const filteredVoiceRecordings = allMessages.filter(
        (msg) =>
          msg.message.text?.startsWith("https") && msg.message.text?.endsWith(".webm")
      );
      setVoiceRecordings(filteredVoiceRecordings);
    };
  
    filterMessagesByType();
  }, [singleChatMessages, groupChatMessages]);

  const handleMedia = () => {
    setOpenMedia(true);
    setOpenDocs(false);
    setOpenSend(true);
    setOpenReceived(true);
  };

  const handleDocs = () => {
    setOpenDocs(true);
    setOpenMedia(false);
    setOpenSend(true);
    setOpenReceived(false);
  };

  const handleSend = () => {
    setOpenSend(true);
    setOpenReceived(false);
  };

  const GetAllFiles = () => {
    setOpenReceived(true);
    setOpenSend(true);
  }
  
  const ClosePreviewPdf = () => {
    setOpenPdfFile(false)
  }

  const ClosePreviewImg = () => {
    setOpenImgFile(false)
  }

  // Group messages by date
  const groupedMessages = messages.reduce((group, msg) => {
    
    const date = new Date(msg.createdAt);
    const monthName = date.toLocaleString('default', { month: 'long' }); 
    const monthYear = `${monthName} ${date.getFullYear()}`;
  
    
    if (!group[monthYear]) {
      group[monthYear] = [];
    }
  
    // Only push messages that start with "http"
    if (msg.message.text.startsWith("http")) {
      group[monthYear].push(msg);
    }
    return group;
  }, {});
  // console.log("groupmessages",groupedMessages);

  const handleDropdownChange = (e) => {
    const value = e.target.value;
    setSelectedValue(value)
    if(selectedValue === "You"){
      GetAllFiles();
    }else if(selectedValue === "All"){
      handleSend();
    }
  };


  const dateAndTime = (date) => {
    const validDate = new Date(date);

    
    const formattedDate = validDate.toLocaleDateString('en-US', {
        month: 'short', 
        day: 'numeric',
        year: 'numeric'
    });
    
    return `${formattedDate}`;
};

  return (
    <>
      <div onClick={() => setOpen(!open)} className="cursor-pointer flex flex-col gap-1">
        <button className="text-black" onClick={() => setOpen(!open)}>
          <PiFilesBold fontSize="30px" onClick={() => setOpen(!open)} className='cursor-pointer' />
        </button>
        <span className="text-black cursor-pointer self-center text-sm text-shadow-sm">Files</span>
      </div>
      {open && (
        <div className={`fixed top-0 left-0 h-full bg-white z-[1000] md:w-[100%] xs:w-full transform transition-transform duration-700 delay-200 ease-in-out xs:overflow-y-scroll xs:overflow-x-hidden
          ${open ? 'transform translate-x-0' : 'transform translate-x-full'}`}>
          <div className="flex">
              <RxCross2
                size="2rem"
                className="text-black font-medium cursor-pointer ml-auto"
                onClick={() => setOpen(false)}
              />
            </div>

          <div className="flex flex-row bg-white h-20 w-full left-0 justify-around sm:justify-between lg:justify-evenly text-center sticky top-0 z-30 border-b-2 border-gray-400">
            <div className="flex flex-row gap-2 self-start ml-4 mt-4">
              <span className="mt-3 md:h-6 md:w-6 xs:h-4 xs:w-4">
                <MdPhotoLibrary />
              </span>
              <h1 className="md:text-2xl xs:text-base font-semibold whitespace-nowrap mt-2">
                Shared Files
              </h1>
            </div>

            <div className="p-2 mb-2">
              <div className="md:w-60 xs:w-40 flex flex-row md:gap-8 xs:gap-4 justify-center text-center bg-white border-2 border-solid border-slate-400 md:p-2 xs:p-2 rounded-md">
                <div className="hover:bg-[#e9ecef] w-24 rounded">
                  <h1
                    className={`text-2xl font-semibold pt-2 cursor-pointer ${
                      openMedia ? "text-[#343a40]" : "text-[#6c757d]"
                    }`}
                    onClick={handleMedia}
                  >
                    Media
                  </h1>
                </div>
                <div className="hover:bg-[#e9ecef] w-24 rounded-lg">
                  <h1
                    className={`text-2xl font-semibold pt-2 cursor-pointer ${
                      openDocs ? "text-[#343a40]" : "text-[#6c757d]"
                    }`}
                    onClick={handleDocs}
                  >
                    Docs
                  </h1>
                </div>
              </div>
            </div>
          </div>
          <div className="flex flex-row gap-20 justify-end z-[-1000]">
      <div className='text-black mt-4 text-xl font-semibold cursor-pointer flex items-center gap-4'>
      <div className="relative mt-5">
        <label>Shared By:</label>
        <select 
          className="cursor-pointer border px-2 py-1 rounded-md shadow-sm lg:mr-12 sm:mr-2 sm:ml-4"
          onChange={handleDropdownChange}
          value={selectedValue}
        >
          <option value="All" className='cursor-pointer'>All</option>
          <option value="You" className='cursor-pointer'>You</option>
        </select>
      </div>
    <div className='text-black lg:mr-16 sm:mr-20 xs:mt-5 lg:mt-4 cursor-pointer'>
       {!ListView ? <MdViewList size={"2rem"} onClick={()=>setListView(!ListView)}/> : <HiViewGrid size={"2rem"}  onClick={()=>setListView(!ListView)}/>}
    </div>
    </div>
        </div>
          <div>
            {(openMedia || openDocs) && (
              <div>
                {Object.keys(groupedMessages)
                  .sort(
                    (a, b) =>
                      new Date(b).getTime() - new Date(a).getTime() 
                        )
                  .map((date) => (
                    <div key={date}>
                      <h2 className="md:text-2xl md:font-bold xs:text-xl xs:font-medium ml-6 mt-4 p-7">
                        {date}
                      </h2>
                      <div className={`${!ListView ? "grid xs:grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 sm:gap-12 xs:gap-1" : "flex flex-col gap-1"} w-full ml-8`}>
                      {groupedMessages[date].map((msg, i) => {
                        const isSent = msg.users[0] === userDetails?.username;
                        const isReceived = msg.users[1] === userDetails?.username;
                        if (
                          (openSend && isSent) || (openReceived && isReceived)
                        ) {
                          if (
                            openMedia &&
                            (msg.message.text.endsWith("jpg") || msg.message.text.endsWith("png"))
                          ) { 
                            return (
                              <div
                                key={i}
                                className={` ${ListView ? "flex items-center w-full hover:bg-gray-100 rounded-lg group" : "relative xs:flex-col xs:gap-5 xs:w-40 md:w-96 xs:h-auto md:h-52 m-1 group"}`}
                              >
                                <div className={`${ListView ? "md:grid md:grid-cols-[auto_1fr_auto_auto_auto] md:gap-12 xs:flex xs:flex-row xs:gap-2 items-center w-full" : "flex sm:flex-col xs:gap-10 xs:flex-row md:flex-row relative"}`}>
                                <div className='flex md:flex-row md:gap-4 xs:gap-2 relative'>
                                    <img src={msg.message.text} alt="image" className={`${ListView ? "md:w-10 md:h-10 xs:w-10 xs:h-10 lg:mr-2 sm:mr-0 xs:mr-0 xs:ml-0" : "md:w-80 md:h-52 xs:w-16 xs:h-14 m-2 hover:opacity-50"} cursor-pointer`} 
                                    onClick={()=>{setOpenImgFile(true) 
                                    setMsgId(msg._id)}}/>
                                    
                                    <p className={`${ListView ? "block md:text-xl md:font-medium  xs:font-light xs:text-xs text-gray-700" : "hidden"} xs:w-full md:w-48`}>{(msg.messageDetails?.files?.name).replace(/[\d-]+/g, '')}</p>
                                </div>
                                  
                                  <p className={`${ListView ? "md:font-medium xs:font-light text-slate-600 flex lg:ml-[55rem] xs:ml-12 md:ml-24 xs:text-xs md:text-base" : "hidden"}`}>{ReadableBytes(msg.messageDetails?.files?.size)}</p>

                                  {contacts.users?.map((contact, index) => (
                                    (contact.username === msg.users[0] || contact.username === msg.users[1]) && (
                                      <div key={index} className="relative inline-block">
                                        {contact?.profilePicture ? (
                                          <img
                                            src={contact?.profilePicture}
                                            alt="Profile"
                                            className={`${ListView ? "block md:w-10 md:h-10 xs:w-8 xs:h-8 md:mr-2 xs:p-2 md:p-0 rounded-full cursor-pointer" : "hidden"}`}
                                            onClick={() => {
                                              setShowPopUp(!showPopUp);
                                              setSelectedMessageId(msg._id);
                                              setSelectedUser(isSent ? msg.users[1] : msg.users[0]);
                                            }}
                                          />
                                          ) : (
                                            <CgProfile
                                              className={`${ListView ? "block cursor-pointer" : "hidden"}`}
                                              size={"2rem"}
                                              onClick={() => {
                                                setShowPopUp(!showPopUp);
                                                setSelectedMessageId(msg._id);
                                                setSelectedUser(isSent ? msg.users[1] : msg.users[0]);
                                              }}
                                            />
                                          )}
                                          {showPopUp && selectedMessageId === msg._id && (
                                            <div 
                                              className={`${ListView ? "absolute -top-10 left-1/2 transform -translate-x-1/2 bg-[#f0eff4] p-2 rounded-lg shadow-lg z-50 block" : "hidden"}`}
                                            >
                                              <p className="text-sm font-bold text-slate-700 break-words">
                                                {selectedUser}
                                              </p>
                                            </div>
                                          )}
                                      </div>
                                    )
                                  ))}


                                <p className={`${ListView ? 'text-grayAccent text-nowrap sm:text-xs xs:text-xs opacity-100 group-hover:opacity-0 block mr-14 ' : 'hidden'}`}>{dateAndTime(msg.createdAt)}</p>
                                
                                <MdOutlineFileDownload className={`${ListView ? "relative md:mr-40 xs:mr-12 opacity-0 group-hover:opacity-100" : "absolute top-2 right-16 text-black bg-white p-1 rounded-sm cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity duration-300"}`}
                                size={"2rem"}
                                onClick={() =>window.open(msg.message.text)}/>
                                </div>

                                <CgProfile className={`${ListView ? 'hidden' : 'block'} absolute top-2 left-2 text-black bg-white p-1 rounded-sm cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity duration-300`}
                                onMouseOver={()=>{
                                  setShowPopUp(!showPopUp)
                                  setSelectedMessageId(msg._id)
                                  setSelectedUser(isSent ? msg.users[1] : msg.users[0])
                                }}
                                size={"2rem"}/>

                                 {showPopUp && selectedMessageId === msg._id && <ProfilePopup selectedMessageId={selectedMessageId} messages={messages} selectedUser={selectedUser} ListView={ListView}/>}
                              </div>
                            );
                          }
                          if (openDocs && msg.message.text.endsWith("pdf")) {
                            return ( 
                              <div
                              key={i}
                              className={` ${ListView ? "flex items-center w-full hover:bg-gray-100 rounded-lg group" : "relative xs:flex-col xs:gap-5 xs:w-40 md:w-96 xs:h-auto md:h-52 m-1 group"}`}>
                              
                              <div className={`${ListView ? "md:grid md:grid-cols-[auto_1fr_auto_auto_auto] md:gap-12 xs:flex xs:flex-row xs:gap-2 items-center w-full" : "flex sm:flex-col xs:gap-10 xs:flex-row md:flex-row relative"}`}>
                              <div className='flex md:flex-row md:gap-4 xs:gap-2 relative'>
                                {
                                  ListView ? <GrDocumentPdf className='text-black cursor-pointer xs:h-8 xs:w-8 md:h-10 md:w-10 mb-3' 
                                  // onClick={() => window.open(msg.message.text)}
                                  onClick={()=>{setOpenPdfFile(true)
                                    setMsgId(msg._id)
                                  }}

                                  /> : (
                                  <div className="md:h-[130px] md:w-[317px] xs:h-20 xs:w-20 overflow-y-hidden rounded-[10px]"onClick={()=>{setOpenPdfFile(true)
                                    setMsgId(msg._id)
                                  }} >
                                    <Worker workerUrl={`https://unpkg.com/pdfjs-dist@3.1.81/build/pdf.worker.min.js`}>
                                    <Suspense fallback={<div>Loading...</div>}>
                                        <PdfThumbnail fileUrl={msg.message.text} />
                                    </Suspense>
                                    </Worker>
                                  </div>)
                                }
                                <p className={`${ListView ? "block md:text-xl md:font-medium xs:font-light xs:text-xs text-gray-700" : "hidden"} xs:w-full md:w-48`}>{msg.messageDetails?.files?.name}</p>
                                </div>
                                <p className={`${ListView ? "md:font-medium xs:font-light text-slate-600 flex lg:ml-[55rem] xs:ml-12 md:ml-24 xs:text-xs md:text-base" : "hidden"}`}>{ReadableBytes(msg.messageDetails?.files?.size)}</p>

                                {contacts.users?.map((contact, index) => (
                                  (contact.username === msg.users[0] || contact.username === msg.users[1]) && (
                                    
                                    <div key={index} className="relative inline-block">
                                      {contact?.profilePicture ? (
                                        <img
                                        src={contact?.profilePicture}
                                        alt="Profile"
                                        className={`${ListView ? "block md:w-10 md:h-10 xs:w-8 xs:h-8 md:mr-2 xs:m-2 xs:p-2 md:p-0 rounded-full cursor-pointer" : "hidden"}`}
                                        onClick={() => {
                                          setShowPopUp(!showPopUp);
                                          setSelectedMessageId(msg._id);
                                          setSelectedUser(isSent ? msg.users[1] : msg.users[0]);
                                        }}
                                      />
                                        ) : (
                                          <CgProfile
                                            className={`${ListView ? "block cursor-pointer sm:hidden md:block" : "hidden"}`}
                                            size={"2rem"}
                                            onClick={() => {
                                              setShowPopUp(!showPopUp);
                                              setSelectedMessageId(msg._id);
                                              setSelectedUser(isSent ? msg.users[1] : msg.users[0]);
                                            }}
                                          />
                                        )}
                                        {showPopUp && selectedMessageId === msg._id && (
                                          <div 
                                            className={`${ListView ? "absolute -top-10 left-1/2 transform -translate-x-1/2 bg-[#f0eff4] p-2 rounded-lg shadow-lg z-50 block" : "hidden"}`}
                                          >
                                            <p className="text-sm font-bold text-slate-700 break-words">
                                              {selectedUser}
                                            </p>    
                                          </div>
                                        )}
                                    </div>
                                    ) 
                                  ))} 
                              
                            
                                <p className={`${ListView ?"text-grayAccent text-nowrap text-xs opacity-100 group-hover:opacity-0 lg:mr-20 block" : "hidden"}`}>{dateAndTime(msg.createdAt)}</p>
                                
                                <MdOutlineFileDownload className={`${ListView ? "xs:mr-12 lg:mr-40 opacity-0 group-hover:opacity-100" : "absolute top-2 right-2 text-black bg-white p-1 rounded-sm cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity duration-300"}`}
                                size={"2rem"}
                                onClick={() =>window.open(msg.message.text)}/>
                                </div>

                                <CgProfile className={`${ListView ? "hidden" : "block"} absolute top-2 left-2 text-black bg-white p-1 rounded-sm cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity duration-300`} 
                                onMouseOver={()=>{
                                  setShowPopUp(!showPopUp)
                                  setSelectedMessageId(msg._id)
                                  setSelectedUser(isSent ? msg.users[1] : msg.users[0])
                                }}
                                size={"2rem"}/>
                              {showPopUp && selectedMessageId === msg._id && (
                                <ProfilePopup selectedMessageId={selectedMessageId} messages={messages} selectedUser={selectedUser} ListView={ListView} />
                              )}
                              </div>
                            
                            );
                          }
                        }
                        return null;
                      })}

                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
          <PreviewPdf pdfs={pdfs} openPdfFile={openPdfFile} msgId={msgId} ClosePreviewPdf={ClosePreviewPdf} />
          <PreviewImages images={images} openImgFile={openImgFile} msgId={msgId} ClosePreviewImg={ClosePreviewImg}/>
        </div>
        
      )}
    </>
  );
};

export default SharedFiles;
