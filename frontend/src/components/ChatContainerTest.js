import React, { useState, useEffect, useRef } from "react";
import format from "date-fns/format";
import axios from "axios";
import Logout from "./Logout";
import ChatInput from "./ChatInput";
import {
  getAllMessageRoute,
  sendFileRoute,
  sendMessageRoute,
  sendMessageToGroupRoute,
  getGroupMessagesRoute,
  sendGroupFileRoute,
  sendAudioRoute,
  sendGroupAudioRoute,
} from "../utilis/APIRoutes";
import { ToastContainer, toast } from "react-toastify";
import { v4 as uuidv4 } from "uuid";
import { BsFillFilePdfFill } from "react-icons/bs";
import "@react-pdf-viewer/core/lib/styles/index.css";
import "@react-pdf-viewer/thumbnail/lib/styles/index.css";
import { CgProfile } from "react-icons/cg";
import ContactChatDetails from "./ContactChatDetails";
import UpdateGroupDetails from "./UpdateGroupDetails";
import VoiceCall from "./VoiceCall";
import VideoCall from "./VideoCall";
import { IoMdNotifications } from "react-icons/io";
import { message } from "antd";

function ChatContainerTest({
  currentChat,
  currentUser,
  userDetails,
  socket,
  onlineUsers,
}) {
  const [messages, setMessages] = useState([]);
  const [arrivalMessage, setArrivalMessage] = useState([]);
  const [OpenContactDetails, setOpenContactDetails] = useState(false);
  const [openGroupDetails, setOpenGroupDetails] = useState(false);
  const [userInChat, setUserInChat] = useState(null);
  const [users, setUsers] = useState([]);

  const scrollRef = useRef();

  const toastOptions = {
    position: "top-right",
    pauseOnHover: "true",
    draggable: "true",
    theme: "light",
  };

  // getting all the messages
  useEffect(() => {
    const fetchMessages = async () => {
      try {
        if (!currentChat) return;
        let response;
        if (currentChat.isGroupChat) {
          response = await axios.get(
            `${getGroupMessagesRoute}/${currentChat._id}/${userDetails._id}`
          );

          if (response.data.success) {
            setMessages(response.data.data);
            setUsers(response.data.users);
            const userInChat = response.data.users.find(
              (user) => user.userId._id === userDetails._id
            );
            setUserInChat(userInChat);

            if (userInChat?.status === "left") {
              // console.log(
              //   "User has left the chat. Handle accordingly if needed."
              // );
            }

            if (userInChat?.status !== "left") {
              socket.current?.emit(
                "join chat",
                currentChat._id,
                userDetails._id
              );
            }
          } else {
            alert(response.data.msg);
            setMessages([]);
          }
        } else {
          // Fetch one-to-one chat messages if it's not a group chat
          response = await axios.post(getAllMessageRoute, {
            from: userDetails?.username,
            to: currentChat.username,
          });
          setMessages(response.data);
        }
      } catch (error) {
        //console.error("Error fetching messages:", error);
      }
    };

    fetchMessages();
  }, [currentChat, userDetails?._id]);

  // sending messages
  const handleSendMsg = async (msg) => {
    try {
      let response;

      if (currentChat.isGroupChat) {
        response = await axios.post(sendMessageToGroupRoute, {
          senderId: userDetails?._id,
          chatId: currentChat._id,
          chatName: currentChat.chatName,
          senderName: userDetails.username,
          messageContent: msg,
        });

        if (response.status === 200) {
          socket.current.emit("send-group-msg", {
            chatId: currentChat._id,
            from: userDetails?.username,
            message: msg,
            date: new Date(),
          });

          const newMessage = {
            fromSelf: true,
            message: msg,
            date: new Date(),
            sender: userDetails,
          };
          setMessages((prevMessages) => [...prevMessages, newMessage]);
        }
      } else {
        response = await axios.post(sendMessageRoute, {
          from: userDetails?.username,
          to: currentChat.username,
          message: msg,
        });

        if (response.status === 200) {
          socket.current.emit("send-msg", {
            to: currentChat.username,
            from: userDetails?.username,
            message: msg,
            date: new Date(),
          });

          const messageData = [...messages];
          messageData.push({ fromSelf: true, message: msg, date: new Date() });
          setMessages(messageData);
        }
      }
    } catch (error) {
      if (error.response && error.response.status === 403) {
        toast.error("You are no longer a participant in this group.");
      } else {
        // console.error("Error sending message:", error);
        toast.error("Failed to send the message.");
      }
    }
  };

  useEffect(() => {
    const handleMessageToGroup = ({ message, sender, chatId }) => {
      if (currentChat._id === chatId) {
        const userInChat = users.find(
          (user) => user.userId._id === userDetails._id
        );
        if (userInChat?.status !== "left") {
          setArrivalMessage({
            fromSelf: false,
            message,
            sender:{ username: sender }, 
            date: new Date(),
          });
        }
      }
    };

    if (socket.current) {
      socket.current.on("group-msg-receive", handleMessageToGroup);
    }

    return () => {
      if (socket.current) {
        socket.current.off("group-msg-receive", handleMessageToGroup);
      }
    };
  }, [socket, currentChat, users, userDetails?.username]);

  // sending file function
  const handleSendFile = async (sendfile, date) => {
    const formData = new FormData();
    formData.append("files", sendfile);
    formData.append("sender", userDetails?._id);
    formData.append("from", userDetails?.username);

    if (currentChat.isGroupChat) {
      formData.append("chatId", currentChat._id);
      formData.append("senderName", userDetails.username);
      formData.append("chatName", currentChat.chatName);
    } else {
      formData.append("to", currentChat.username);
    }

    try {
      let response;

      if (currentChat.isGroupChat) {
        response = await axios.post(
          `${sendGroupFileRoute}/getFiles`,
          formData,
          {
            headers: { "Content-Type": "multipart/form-data" },
          }
        );
      } else {
        response = await axios.post(sendFileRoute, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      }

      const Url = response.data.data.message.text;
      const messageDetails = response.data.data.messageDetails;

      if (currentChat.isGroupChat) {
        socket.current.emit("group-file-upload", {
          chatId: currentChat._id,
          from: userDetails?.username,
          Url,
          messageDetails,
          date: new Date(),
        });
      } else {
        socket.current.emit("send-file", {
          to: currentChat.username,
          from: userDetails?.username,
          Url,
          messageDetails,
          date: new Date(),
        });
      }
      if (response.status === 200) {
        setMessages((prevMessages) => [
          ...prevMessages,
          {
            fromSelf: true,
            message: Url,
            messageDetails: messageDetails,
            date: new Date(),
          },
        ]);
      } else if (response.status === 400) {
        toast.error(response.message, toastOptions);
      }
    } catch (error) {
      // console.log("error", error);
    }
  };

  //voice recording function
  const handleAudioFile = async (blob) => {
    const base64Audio = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(blob);
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
    });

    let formData;
    let sendAudioRouteUrl;
    let socketEvent;
    if (currentChat.isGroupChat) {
      // Group chat
      formData = {
        audio: base64Audio,
        sender: userDetails?._id,
        senderName: userDetails.username,
        chatName: currentChat.chatName,
        chatId: currentChat._id,
      };
      sendAudioRouteUrl = sendGroupAudioRoute;
      socketEvent = "send-group-msg";
    } else {
      // One-to-one chat
      formData = {
        audio: base64Audio,
        from: userDetails?.username,
        to: currentChat.username,
      };
      sendAudioRouteUrl = sendAudioRoute;
      socketEvent = "send-msg";
    }

    try {
      const response = await axios.post(sendAudioRouteUrl, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      const Url = response.data.data.message.text;

      socket.current.emit(socketEvent, {
        ...(currentChat.isGroupChat
          ? { chatId: currentChat._id }
          : { to: currentChat.username }),
        from: userDetails?.username,
       message: Url,
        date: new Date(),
      });
      if (response.status === 200) {
        setMessages((prevMessages) => [
          ...prevMessages,
          { fromSelf: true, message: Url, date: new Date() },
        ]);
      } else if (response.status === 400) {
        toast.error(response.data.msg, toastOptions);
      }
    } catch (error) {
      //console.log("Error sending audio message:", error);
      toast.error("Failed to send the audio message.", toastOptions);
    }
  };

  const handleChatUpdate = (updatedChat) => {
    // Update current chat details dynamically
    if (updatedChat._id === currentChat._id) {
      currentChat.chatName = updatedChat.chatName;
      currentChat.profilePic = updatedChat.profilePic;
    }
  };


  //receive msgs, files, notifications
  useEffect(() => {
    // Request notification permission
    const requestNotificationPermission = async () => {
      if ("Notification" in window) {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          //alert("Permission denied for notifications")
        }
      }
    };
    //handle receiving message
    const handleMessage = ({ message, sender, date }) => {
      if (currentChat && currentChat.username === sender) {
        setArrivalMessage({ fromSelf: false, message, date: new Date() });

        new Notification(`New message from ${sender}`, {
          body: message,
          icon: <IoMdNotifications />,
        });
      }
    };

    //handle receiving file
    const handleFile = ({ message, sender, messageDetails }) => {
      if (currentChat && currentChat.username === sender) {
        if (messageDetails) {
          setArrivalMessage({
            fromSelf: false,
            message,
            messageDetails,
            date: new Date(),
          });

          new Notification(`New file from ${sender}`, {
            body: messageDetails.fileName || "You have received a new file.",
            icon: <IoMdNotifications />,
          });
        } else {
          //console.error("messageDetails is missing or undefined");
        }
      }
    };

    const handleGroupFileReceive = ({
      fileUrl,
      sender,
      chatId,
      messageDetails,
    }) => {
      if (currentChat._id === chatId) {
        if (messageDetails) {
          setArrivalMessage({
            fromSelf: false,
            sender:{username:sender},
            message: fileUrl,
            messageDetails,
            date: new Date(),
          });
        } else {
          //console.error("messageDetails is missing or undefined");
        }
      }
    };

    requestNotificationPermission();
    if (socket.current) {
      socket.current.on("group-file-receive", handleGroupFileReceive);
      socket.current.on("msg-recieve", handleMessage);
      socket.current.on("file-upload", handleFile);
    }

    return () => {
      if (socket.current) {
        socket.current.off("group-file-receive", handleGroupFileReceive);
        socket.current.off("msg-recieve", handleMessage);
        socket.current.off("file-upload", handleFile);
      }
    };
  }, [socket, currentChat, userDetails?._id]);

  useEffect(() => {
    if (arrivalMessage) {
      setMessages((prev) => [
        ...prev,
        {
          ...arrivalMessage,
          senderName:
            arrivalMessage.sender?.username ||
            arrivalMessage.sender?.name ||
            "Unknown",
        },
      ]);
    }
  }, [arrivalMessage]);

  // setting scroll scrollIntoView
  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const dateAndTime = (date) => {
    const validDate = new Date(date);

    const formattedDate = validDate.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });

    const formattedTime = validDate.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "numeric",
      hour12: true,
    });

    return `${formattedTime}`;
  };

  // function for format date
  const formatDate = (date) => {
    const parsedDate = Date.parse(date);
    if (!isNaN(parsedDate)) {
      return format(new Date(parsedDate), "EEEE, MMMM d");
    }
    return "Invalid Date";
  };

  const isDifferentDay = (currentMessageDate, previousMessageDate) => {
    const currentParsed = Date.parse(currentMessageDate);
    const previousParsed = Date.parse(previousMessageDate);

    if (!isNaN(currentParsed) && !isNaN(previousParsed)) {
      return (
        format(new Date(currentParsed), "yyyy-MM-dd") !==
        format(new Date(previousParsed), "yyyy-MM-dd")
      );
    }
    return false;
  };

  //   function to display messages according to their type
  const renderMessageContent = (message) => {
    return (
      <>
        {message.message && message.message.startsWith("http") ? (
          <>
            {message.message.endsWith("jpg") ||
            message.message.endsWith("png") ||
            message.message.endsWith("jpeg") ? (
              <div
                onClick={() =>
                  window.open(
                    `${message.message}?${new Date().getTime()}`,
                    "_blank"
                  )
                }
              >
                <img
                  src={`${message.message}?${new Date().getTime()}`}
                  alt="File content"
                  className="md:w-48 md:h-48 xs:w-32 xs:h-32 object-cover"
                />
                <p className="text-xs text-end font-medium text-gray-500 p-0 pt-1">
                  {dateAndTime(message.date)}{" "}
                </p>
              </div>
            ) : message.message.endsWith("pdf") ? (
              <>
                <div
                  onClick={() =>
                    window.open(
                      `${message.message}?${new Date().getTime()}`,
                      "_blank"
                    )
                  }
                  className="flex items-center md:w-64 md:h-auto text-grayAccent cursor-pointer md:block xs:hidden"
                >
                  <div class="bg-green-800 text-white rounded-lg p-1 md:w-64 inline-block relative">
                    <div class="flex items-center">
                      <div class="mr-1">
                        <BsFillFilePdfFill className="h-8 w-8 text-green-200" />
                      </div>
                      <div class="flex-1">
                        <p>Pdf File</p>
                      </div>
                    </div>
                    <div class="flex justify-end text-sm text-gray-500 mt-2">
                      <p>{dateAndTime(message.date)}</p>
                    </div>
                  </div>
                </div>
                <div
                  className="flex flex-row gap-2 cursor-pointer w-16 md:hidden"
                  onClick={() =>
                    window.open(
                      `${message.message}?${new Date().getTime()}`,
                      "_blank"
                    )
                  }
                >
                  <BsFillFilePdfFill className="h-6 w-6 text-green-800" />
                  <p>Pdf file</p>
                </div>
              </>
            ) : message.message.endsWith("webm") ? (
              <div className="flex flex-col items-center md:items-start space-y-2 p-2 bg-gray-800 rounded-lg shadow-md w-full md:w-auto">
                    <audio
                        controls
                        className="xs:w-28 sm:w-40 md:w-80 md:h-10 xs:h-8 rounded-md bg-gray-900 focus:outline-none xs:p-1 md:p-0"
                    >
                        <source src={message.message} type="audio/webm" />
                        Your browser does not support the audio element.
                    </audio>
                    <div className="flex justify-between items-center w-full text-xs text-gray-400">
                        <p className="font-medium">{message.messageDetails?.files?.name || "Audio File"}</p>
                        <p>{dateAndTime(message.date)}</p>
                    </div>
                    </div>
            ) : null}
          </>
        ) : (
          <div className="">
            <p className="cursor-pointer">{message.message}</p>
            <span className="text-xs text-gray-400 font-medium p-0">
              <p>{dateAndTime(message.date)}</p>
            </span>
          </div>
        )}
      </>
    );
  };

  return (
    <>
      {currentChat && (
        <div className={`relative flex flex-col xs:w-screen sm:w-[94%] xs:h-[101.5vh] xsm:h-[101vh] sm:h-[100vh] md:w-[100vw] md:ml-[2.8rem] lg:ml-0 xs:ml-8 sm:ml-6 bg-white pt-16`}>
          <div className="flex items-center justify-between bg-gray-200 xs:p-2 md:p-4 border-b border-gray-300 xs:w-auto">
            <div className="flex items-center gap-4 xs:ml-10 md:ml-0">
              {currentChat.isGroupChat ? (
                currentChat?.profilePic ? (
                  <img
                    src={currentChat?.profilePic}
                    className="w-10 h-10 rounded-full cursor-pointer"
                    onClick={() => setOpenGroupDetails(!openGroupDetails)}
                  />
                ) : (
                  <div>
                    <CgProfile
                      size={"2rem"}
                      className="text-black cursor-pointer"
                      onClick={() => setOpenGroupDetails(true)}
                    />
                  </div>
                )
              ) : currentChat?.profilePicture ? (
                <img
                  src={currentChat?.profilePicture}
                  className="w-10 h-10 rounded-full  cursor-pointer"
                  onClick={() => setOpenContactDetails(!OpenContactDetails)}
                />
              ) : (
                <CgProfile
                  size={"2rem"}
                  className="text-black cursor-pointer"
                  onClick={() => setOpenContactDetails(true)}
                />
              )}

              <div>
                <h2 className="text-2xl font-semibold text-black">
                  {currentChat.isGroupChat
                    ? currentChat.chatName
                    : currentChat.username}
                </h2>
                <div className="text-xs italic text-slate-600">
                  {currentChat.isGroupChat ? null : onlineUsers?.some(
                      (user) => user?.userId === currentChat.username
                    ) ? (
                    <p>online</p>
                  ) : (
                    <p>offline</p>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-row gap-5">
              <VoiceCall
                setMessages={setMessages}
                socket={socket}
                userDetails={userDetails}
                currentChat={currentChat}
                setArrivalMessage={setArrivalMessage}
              />
              <VideoCall
                setMessages={setMessages}
                socket={socket}
                userDetails={userDetails}
                currentChat={currentChat}
                setArrivalMessage={setArrivalMessage}
              />
              {/* <Logout /> */}
            </div>
          </div>
          <div className="flex-auto overflow-y-auto px-2 relative xs:z-10 xs:ml-11 md:ml-0 hide-scrollbar">
            {messages.length === 0 && userInChat?.status === "left" && (
              <div className="text-center text-gray-500 mt-4">
                You have left the group. You can only view previous messages.
              </div>
            )}
            {messages.map((message, index) => {
              const previousMessage = messages[index - 1];
              const showDateTag =
                !previousMessage ||
                isDifferentDay(message.date, previousMessage.date);
              if (
                userInChat?.status === "left" &&
                new Date(message.date) > new Date(userInChat?.leftAt)
              ) {
                return null;
              }

              return (
                <div key={message.id} className="mt-3 relative">
                  {showDateTag && (
                    <div className="my-4 z-20 w-full flex justify-center">
                      <div className="flex justify-center items-center text-center self-center md:pb-2 xs:pb-1 rounded-md md:font-bold xs:font-normal bg-[#f5f5f5] shadow">
                        <span>{formatDate(message.date)}</span>
                      </div>
                    </div>
                  )}
                  <div
                    ref={scrollRef}
                    key={uuidv4()}
                    className={`flex ${
                      message.fromSelf ? "justify-end" : "justify-start"
                    } mb-4`}
                  >
                    <div
                      className={`relative md:max-w-[60%] xs:max-w-[50%] p-2 z-10 ṃd:text-xs xs:text-xs lg:text-xl rounded-2xl shadow-md break-words word-break break-all ${message.fromSelf ?
                        'bg-darkBackground opacity-80 text-black text-wrap shadow-xl shadow-[#]' : 'bg-textColor text-black text-wrap shadow-xl shadow-gray-300'}`}
                    >
                      <p className="font-semibold text-sm mb-1">
                        {currentChat?.isGroupChat
                          ? message.fromSelf
                            ? "You"
                            : message?.sender?.username || "Unknown"
                          : null}
                      </p>

                      {renderMessageContent(message)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <ChatInput
            handleSendMsg={handleSendMsg}
            handleSendFile={handleSendFile}
            currentChat={currentChat}
            currentUser={currentUser}
            userDetails={userDetails}
            handleAudioFile={handleAudioFile}
          />

          <ToastContainer />
        </div>
      )}
      {OpenContactDetails && (
        <ContactChatDetails
          currentChat={currentChat}
          OpenContactDetails={OpenContactDetails}
          closeContactDetails={() => setOpenContactDetails(false)}
        />
      )}

      {openGroupDetails && (
        <UpdateGroupDetails
          currentUser={currentUser}
          currentChat={currentChat}
          userDetails={userDetails}
          openGroupDetails={openGroupDetails}
          closeGroupDetails={() => setOpenGroupDetails(false)}
          onChatUpdate={handleChatUpdate}
        />
      )}
   


    {currentChat &&<div className="flex-1 p-2 sm:p-6 justify-between flex flex-col h-screen">
      {/* Chat Header */}
      <div className="flex sm:items-center justify-between py-3 border-b-2 border-gray-200">
        <div className="relative flex items-center space-x-4">
          <div className="relative">
            <span className="absolute text-green-500 right-0 bottom-0">
              <svg width="20" height="20">
                <circle cx="8" cy="8" r="8" fill="currentColor"></circle>
              </svg>
            </span>
            <img
              src="https://images.unsplash.com/photo-1549078642-b2ba4bda0cdb?ixlib=rb-1.2.1&ixid=eyJhcHBfaWQiOjEyMDd9&auto=format&fit=facearea&facepad=3&w=144&h=144"
              alt="Profile"
              className="w-10 sm:w-16 h-10 sm:h-16 rounded-full"
            />
          </div>
          <div className="flex flex-col leading-tight">
            <div className="text-2xl mt-1 flex items-center">
              <span className="text-gray-700 mr-3">Anderson Vanhron</span>
            </div>
            <span className="text-lg text-gray-600">Junior Developer</span>
          </div>
        </div>
        <div className="flex items-center space-x-2">
          {/* Action Buttons */}
          <button
            type="button"
            className="inline-flex items-center justify-center rounded-lg border h-10 w-10 transition duration-500 ease-in-out text-gray-500 hover:bg-gray-300 focus:outline-none"
          >
            {/* Search Icon */}
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              className="h-6 w-6"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M21 21l-6-6m2-5a7 7 0 1114 0 7 7 0 01-14 0z"
              />
            </svg>
          </button>
          <button
            type="button"
            className="inline-flex items-center justify-center rounded-lg border h-10 w-10 transition duration-500 ease-in-out text-gray-500 hover:bg-gray-300 focus:outline-none"
          >
            {/* Heart Icon */}
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              className="h-6 w-6"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
              />
            </svg>
          </button>
          <button
            type="button"
            className="inline-flex items-center justify-center rounded-lg border h-10 w-10 transition duration-500 ease-in-out text-gray-500 hover:bg-gray-300 focus:outline-none"
          >
            {/* Notification Icon */}
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              className="h-6 w-6"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
              />
            </svg>
          </button>
        </div>
      </div>
      {/* Messages */}
      <div
        id="messages"
        className="flex flex-col space-y-4 p-3 overflow-y-auto scrollbar-thumb-blue scrollbar-thumb-rounded scrollbar-track-blue-lighter scrollbar-w-2 scrolling-touch"
      >
        {/* Individual Chat Messages */}
        {/* Add your chat messages here as divs */}
        <div ref={messagesEndRef}></div>
      </div>
      {/* Input Field */}
      <div className="border-t-2 border-gray-200 px-4 pt-4 mb-2 sm:mb-0">
        <div className="relative flex">
          <input
            type="text"
            placeholder="Write your message!"
            className="w-full focus:outline-none focus:placeholder-gray-400 text-gray-600 placeholder-gray-600 pl-12 bg-gray-200 rounded-md py-3"
          />
          <div className="absolute right-0 items-center inset-y-0 hidden sm:flex">
            <button
              type="button"
              className="inline-flex items-center justify-center rounded-lg px-4 py-3 transition duration-500 ease-in-out text-white bg-blue-500 hover:bg-blue-400 focus:outline-none"
            >
              <span className="font-bold">Send</span>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-6 w-6 ml-2 transform rotate-90"
              >
                <path d="M10.894 2.553a1 1 0 00-1.788 0l-7 14a1 1 0 001.169 1.409l5-1.429A1 1 0 009 15.571V11a1 1 0 112 0v4.571a1 1 0 00.725.962l5 1.428a1 1 0 001.17-1.408l-7-14z" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>}
    </>
  );
}

export default ChatContainerTest;




