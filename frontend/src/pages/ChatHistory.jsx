import React, { useState, useEffect, useMemo } from "react";
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { ArrowLeft, FileText, Image, Mic, MessageSquare } from "lucide-react";
import { FaRegImage, FaRegFilePdf } from "react-icons/fa";
import { MdKeyboardVoice } from "react-icons/md";
import { getAllMessageHistory, fetchingCurrentUserDetails } from '../utilis/APIRoutes';
import { getStoredUser } from '../utilis/authStorage';
import ErrorRoute from './ErrorRoute';
import PreviewPdf from '../components/PreviewPdf';
import PreviewImages from '../components/PreviewImages';
import '../index.css';
import PreviewVoiceRecording from "../components/PreviewVoiceRecording";
import { IconButton, Spinner, EmptyState, ThemeToggle } from "../components/ui";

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
      const storedUser = getStoredUser();
      if (!storedUser) {
        navigate("/login");
      } else {
        const user = JSON.parse(storedUser);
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
      <div className="rq-app flex min-h-screen items-center justify-center gap-3">
        <Spinner size={24} />
        <span className="text-sm text-rq-muted">Loading...</span>
      </div>
    );
  }

  const activeRows = showGrpChatHistory ? groupChatMessages : singleChatMessages;

  const renderMessageCell = (row) => {
    const messageText = row?.message?.text || "";
    if (messageText.startsWith("http")) {
      if (messageText.endsWith("jpg") || messageText.endsWith("png")) {
        return (
          <button
            type="button"
            className="inline-flex items-center gap-2 text-rq-accent hover:underline"
            onClick={() => { setOpenImgFile(true); setMsgId(row._id); }}
          >
            <Image size={15} />
            <span>{row.messageDetails?.files?.name || "Image File"}</span>
          </button>
        );
      }
      if (messageText.endsWith("pdf")) {
        return (
          <button
            type="button"
            className="inline-flex items-center gap-2 text-rq-accent hover:underline"
            onClick={() => { setOpenPdfFile(true); setMsgId(row._id); }}
          >
            <FileText size={15} />
            <span>{row.messageDetails?.files?.name || "Pdf File"}</span>
          </button>
        );
      }
      if (messageText.endsWith("webm")) {
        return (
          <button
            type="button"
            className="inline-flex items-center gap-2 text-rq-accent hover:underline"
            onClick={() => { setOpenAudioRecording(true); setMsgId(row._id); }}
          >
            <Mic size={15} />
            <span>Voice Recording File</span>
          </button>
        );
      }
      if (messageText.endsWith("call")) {
        return <span className="text-rq-faint text-xs">Call log</span>;
      }
    }
    return <span className="text-rq-text">{messageText}</span>;
  };

  return (
    <>
      {role === "admin" ? (
        <div className="rq-app h-screen overflow-y-auto rq-scroll flex flex-col">
          <div className="h-16 px-6 border-b border-rq-line bg-rq-sidebar flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <IconButton icon={ArrowLeft} label="Back to chat" onClick={() => navigate("/")} />
              <h1 className="text-lg font-semibold text-rq-text">
                {showGrpChatHistory ? "Group Chat History" : "Single Chat History"}
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="bg-rq-accent text-white px-3 py-1.5 rounded-lg text-xs font-medium hover:opacity-90 transition"
                onClick={() => setShowGroupChatHistory(!showGrpChatHistory)}
              >
                {showGrpChatHistory ? "Show Single Chat" : "Show Group Chat"}
              </button>
              <ThemeToggle />
            </div>
          </div>

          <div className="p-6 flex-1 min-h-0 overflow-y-auto rq-scroll">
            {activeRows.length === 0 ? (
              <EmptyState icon={MessageSquare} title="No chat history" />
            ) : (
              <div className="rounded-xl border border-rq-line overflow-x-auto bg-rq-panel">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-rq-elevated text-xs uppercase text-rq-muted border-b border-rq-line">
                    <tr>
                      <th className="px-4 py-3 font-semibold">#</th>
                      {showGrpChatHistory ? (
                        <>
                          <th className="px-4 py-3 font-semibold">Group Name</th>
                          <th className="px-4 py-3 font-semibold">Sender</th>
                        </>
                      ) : (
                        <>
                          <th className="px-4 py-3 font-semibold">Sender</th>
                          <th className="px-4 py-3 font-semibold">Receiver</th>
                        </>
                      )}
                      <th className="px-4 py-3 font-semibold">Message</th>
                      <th className="px-4 py-3 font-semibold">Date</th>
                      <th className="px-4 py-3 font-semibold">Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeRows.map((row, idx) => (
                      <tr key={row._id || idx} className="border-b border-rq-line hover:bg-rq-hover transition">
                        <td className="px-4 py-3 text-rq-faint">{idx + 1}</td>
                        {showGrpChatHistory ? (
                          <>
                            <td className="px-4 py-3 text-rq-text font-medium">{row.chatName}</td>
                            <td className="px-4 py-3 text-rq-muted">{row.senderName}</td>
                          </>
                        ) : (
                          <>
                            <td className="px-4 py-3 text-rq-text font-medium">{row.users?.[0]}</td>
                            <td className="px-4 py-3 text-rq-muted">{row.users?.[1]}</td>
                          </>
                        )}
                        <td className="px-4 py-3 max-w-md truncate">{renderMessageCell(row)}</td>
                        <td className="px-4 py-3 text-rq-muted whitespace-nowrap">
                          {new Date(row.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 text-rq-faint whitespace-nowrap">
                          {new Date(row.createdAt).toLocaleTimeString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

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