import { AgGridReact } from "ag-grid-react";
import "ag-grid-community/styles/ag-grid.css";
import "ag-grid-community/styles/ag-theme-quartz.css";
import React, { useMemo, useState, useEffect } from "react";
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { getAllMessageHistory, fetchingCurrentUserDetails } from '../utilis/APIRoutes';
import ErrorRoute from './ErrorRoute';
import { FaRegFilePdf } from "react-icons/fa6";
import PreviewPdf from '../components/PreviewPdf';
import PreviewImages from '../components/PreviewImages';
import { FaRegImage } from "react-icons/fa6";
import { MdKeyboardVoice } from "react-icons/md";
import '../index.css';
import PreviewVoiceRecording from "../components/PreviewVoiceRecording";
import { MdGroups } from "react-icons/md";
import CustomPagination from "../components/CustomPagination";
import { FaUser } from "react-icons/fa";

const ChatHistory = () => {
  const navigate = useNavigate();
  const [messages, setMessages] = useState([]); // All messages (both single and group)
  const [singleChatMessages, setSingleChatMessages] = useState([]); // Single chat only
  const [groupChatMessages, setGroupChatMessages] = useState([]); // Group chat only
  const [currentUser, setCurrentUser] = useState(undefined);
  const [role, setRole] = useState(undefined);
  const [loading, setLoading] = useState(true);
  const [pdfs, setPdfs] = useState([]);
  const [images, setImages] = useState([]);
  const [voiceRecordings, setVoiceRecordings] = useState([]);
  const [openPdfFile, setOpenPdfFile] = useState(false);
  const [openImgFile, setOpenImgFile] = useState(false);
  const [openAudioRecording, setOpenAudioRecording] = useState(false);
  const [msgId, setMsgId] = useState(undefined);
  const [showGrpChatHistory, setShowGroupChatHistory] = useState(false)


  // Fetch current user details
  useEffect(() => {
    const fetchCurrentUser = async () => {
      if (!localStorage.getItem("chat-app-user")) {
        navigate("/login");
      } else {
        const user = await JSON.parse(localStorage.getItem("chat-app-user"));
        setCurrentUser(user);
      }
    };
    fetchCurrentUser();
  }, [navigate]);

  // Fetch user role
  useEffect(() => {
    const fetchData = async () => {
      try {
        if (currentUser) {
          const response = await axios.get(`${fetchingCurrentUserDetails}/${currentUser}`);
          setRole(response.data.user.role);
          setLoading(false);
        }
      } catch (error) {
        //console.log("error", error);
        setLoading(false);
      }
    };
    fetchData();
  }, [currentUser]);

  // Fetch all messages and separate single and group chats
  useEffect(() => {
    const fetchAllMsgs = async () => {
      if (currentUser) {
        try {
          const response = await axios.get(`${getAllMessageHistory}`);
          const allMessages = response.data.data;
          
          const groupMsgs = allMessages.filter((msg) => msg.users.length > 2);

          setGroupChatMessages(groupMsgs);
          const directMsgs = allMessages.filter((msg) => msg.users.length === 2);
          setSingleChatMessages(directMsgs); 

          setMessages(allMessages);
        } catch (error) {
          //console.log("error", error);
        }
      }
    };
    fetchAllMsgs();
  }, [currentUser]);


  // Filtering for PDFs, Images, and Voice Recordings  
  useEffect(() => {
    const filterMessagesByType = () => {
      const allMessages = [...singleChatMessages, ...groupChatMessages];
  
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


  // Column definitions for the table
  const columnDefs = useMemo(() => [
    { headerName: "Index", valueGetter: "node.rowIndex + 1", width: 100, cellStyle: {
      fontSize: '20px', 
      fontFamily: 'Arial, sans-serif'
    }, },
    { headerName: "Sender", field: "sender", sortable: true, filter: true, width: 250, cellStyle: {
      fontSize: '20px',  // Increase font size
      fontFamily: 'Arial, sans-serif',  // Change font style
    }, },
    { 
      headerName: "Receiver", 
      valueGetter: (params) => {
        const users = params.data.users || [];
        return users.length > 1 ? users[1] : "N/A";
      },
      sortable: true, 
      filter: true, 
      width: 250,
      cellStyle: {
        fontSize: '20px',  // Increase font size
        fontFamily: 'Arial, sans-serif',  // Change font style
      }, 
    },
    {
      headerName: "Message Content", 
      field: "message.text", 
      cellRenderer: (params) => {
        const messageText = params.value;
        if (messageText.startsWith('http')) {
          if (messageText.endsWith('jpg') || messageText.endsWith('png')) {
            return (
              <div className='flex items-center gap-2 text-blue-500 cursor-pointer' onClick={() => { setOpenImgFile(true); setMsgId(params.data._id); }}>
                <FaRegImage size="1.5rem" />
                <p>{params.data.messageDetails?.files?.name || "Image File"}</p>
              </div>
            );
          } else if (messageText.endsWith('pdf')) {
            return (
              <div className="flex items-center gap-2 text-blue-500 cursor-pointer" onClick={() => { setOpenPdfFile(true); setMsgId(params.data._id); }}>
                <FaRegFilePdf size="1.5em" />
                <p>{params.data.messageDetails?.files?.name || 'Pdf File'}</p>
              </div>
            );
          }
          else if (messageText.endsWith('webm')) {
            return (
              <div className="flex items-center gap-2 text-blue-500 cursor-pointer" onClick={() => { setOpenAudioRecording(true); setMsgId(params.data._id); }}>
                <MdKeyboardVoice size="1.5em" />
                <p>Voice Recording File</p>
              </div>
            );
          }
        }
        return <p>{messageText}</p>;
      },
      width: 500,
      cellStyle: {
        fontSize: '20px',  
        fontFamily: 'Arial, sans-serif',  
      },
    },
    { headerName: "Date", field: "createdAt", valueFormatter: (params) => new Date(params.value).toLocaleDateString(), sortable: true, filter: true, width: 280, cellStyle: {
      fontSize: '20px',  
      fontFamily: 'Arial, sans-serif', 
    }, },
    { headerName: "Time", field: "createdAt", valueFormatter: (params) => new Date(params.value).toLocaleTimeString(), sortable: true, filter: true, width: 280, cellStyle: {
      fontSize: '20px',  
      fontFamily: 'Arial, sans-serif', 
    },},
  ], []);

  const groupColumnDefs = useMemo(() => [
    { headerName: "Index", valueGetter: "node.rowIndex + 1", width: 100,  cellStyle: {
      fontSize: '20px', 
      fontFamily: 'Arial, sans-serif'
    }, },
    { headerName: "Group Name", field: "chatName", sortable: true, filter: true, width: 250,  cellStyle: {
      fontSize: '20px', 
      fontFamily: 'Arial, sans-serif'
    }, },
    { 
      headerName: "Sender", 
      field:"senderName",
      sortable: true, 
      filter: true, 
      width: 250,
      cellStyle: {
        fontSize: '20px', 
        fontFamily: 'Arial, sans-serif'
      }, 
    },
    {
      headerName: "Message Content", 
      field: "message.text", 
      cellRenderer: (params) => {
        const messageText = params.value;
        if (messageText.startsWith('http')) {
          if (messageText.endsWith('jpg') || messageText.endsWith('png')) {
            return (
              <div className='flex items-center gap-2 text-blue-500 cursor-pointer' onClick={() => { setOpenImgFile(true); setMsgId(params.data._id); }}>
                <FaRegImage size="1.5rem" />
                <p>{params.data.messageDetails?.files?.name || "Image File"}</p>
              </div>
            );
          } else if (messageText.endsWith('pdf')) {
            return (
              <div className="flex items-center gap-2 text-blue-500 cursor-pointer" onClick={() => { setOpenPdfFile(true); setMsgId(params.data._id); }}>
                <FaRegFilePdf size="1.5em" />
                <p>{params.data.messageDetails?.files?.name || 'Pdf File'}</p>
              </div>
            );
          }
          else if (messageText.endsWith('webm')) {
            return (
              <div className="flex items-center gap-2 text-blue-500 cursor-pointer" onClick={() => { setOpenAudioRecording(true); setMsgId(params.data._id); }}>
                <MdKeyboardVoice size="1.5em" />
                <p>Voice Recording File</p>
              </div>
            );
          }else if(messageText.endsWith('call')){
            return (
              <div className="hidden" >
                <p>Voice Recording File</p>
              </div>
            );
          }
        }
        return <p>{messageText}</p>;
      },
      width: 500,
      cellStyle: {
        fontSize: '20px', 
        fontFamily: 'Arial, sans-serif'
      },
    },
    { headerName: "Date", field: "createdAt", valueFormatter: (params) => new Date(params.value).toLocaleDateString(), sortable: true, filter: true, width: 280,  cellStyle: {
      fontSize: '20px', 
      fontFamily: 'Arial, sans-serif'
    }, },
    { headerName: "Time", field: "createdAt", valueFormatter: (params) => new Date(params.value).toLocaleTimeString(), sortable: true, filter: true, width: 280,  cellStyle: {
      fontSize: '20px', 
      fontFamily: 'Arial, sans-serif'
    },},
  ], []);

  if (loading) {
    return (
      <div className="relative flex min-h-screen items-center justify-center">
        <svg className="motion-reduce:hidden animate-spin h-10 w-10 text-greenAccent" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8h8a8 8 0 01-8 8v-8H4z"></path>
        </svg>
        <span className="ml-4 text-xl text-greenAccent">Loading...</span>
      </div>
    );
  }

  return (
    <>
      {role === "admin" ? (
        <div className="h-[100vh] bg-[#314559] xs:w-full lg:w-5/6 md:w-full ml-auto z-10 relative sm:pt-10 overflow-y-auto">
          <div className="relative p-4">
            <h1 className="sm:text-3xl xs:text-2xl xs:font-bold lg:font-bold xs:p-2 sm:p-4 lg:p-2 lg:text-4xl text-center lg:text-shadow-sm text-[#6bcf9e]">Chat History of All Users</h1>
            <button
            className="md:absolute xs:hidden md:block md:right-4 md:top-1/2 transform -translate-y-1/2 bg-blue-500 text-white px-4 py-2 rounded-md hover:bg-blue-600"
            onClick={() => setShowGroupChatHistory(!showGrpChatHistory)}
            >
            {showGrpChatHistory ? "Show Single Chat" : "Show Group Chat"}
            </button>
            {
              showGrpChatHistory ? <FaUser className="absolute xs:block md:hidden h-10 w-10 p-2 text-darkBackground right-2 bg-textColor shadow-xl shadow-darkBackground rounded-full"  onClick={() => setShowGroupChatHistory(!showGrpChatHistory)}/>
              :<MdGroups className="absolute xs:block md:hidden h-10 w-10 p-2 text-darkBackground right-2 bg-textColor shadow-xl shadow-darkBackground rounded-full"  onClick={() => setShowGroupChatHistory(!showGrpChatHistory)}/>
            }
            
          </div>
          {
            showGrpChatHistory ? (
              <div className="ag-theme-quartz md:h-[85%] xs:h-[80%] w-100%">
              <h2 className="text-2xl font-bold text-center text-gray-400  p-2">Group Chat Messages</h2>
              <AgGridReact
                rowData={groupChatMessages}
                columnDefs={groupColumnDefs}
                rowSelection="multiple"
                pagination={true}
                paginationPageSize={10}
                frameworkComponents={{
                  customPagination: CustomPagination,
                }}
                components={{
                  agPaginationPanel: 'customPagination',
                }}
              />
            </div>
            ) : (
            <div className="ag-theme-quartz md:h-[85%] xs:h-[80%] w-100%">
              <h2 className="text-2xl font-bold text-center text-gray-400  p-2">Single Chat Messages</h2>
              <AgGridReact
                rowData={singleChatMessages}
                columnDefs={columnDefs}
                rowSelection="multiple"
                pagination={true}
                paginationPageSize={10}
                frameworkComponents={{
                  customPagination: CustomPagination,
                }}
                components={{
                  agPaginationPanel: 'customPagination',
                }}
              />
            </div>
            ) 
          }
          
          {/* Preview Modals for PDF, Image, and Audio Recording */}
          <PreviewPdf openPdfFile={openPdfFile} ClosePreviewPdf={() => setOpenPdfFile(false)} pdfs={pdfs} msgId={msgId} />
          <PreviewImages openImgFile={openImgFile} ClosePreviewImg={() => setOpenImgFile(false)} msgId={msgId} images={images} />
          <PreviewVoiceRecording ClosePreviewRecording={() => setOpenAudioRecording(false)} openAudioRecording={openAudioRecording} voiceRecordings={voiceRecordings} msgId={msgId} />
        </div>
      ) : (
        <ErrorRoute />
      )}
    </>
  );
};

export default ChatHistory;