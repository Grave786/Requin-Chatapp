import React, { useState, useEffect, useRef } from "react";
import format from "date-fns/format";
import axios from "axios";
import ChatInput from "./ChatInput";
import { getAllMessageRoute, sendFileRoute, sendMessageRoute, sendMessageToGroupRoute, getGroupMessagesRoute, sendGroupFileRoute, sendAudioRoute, sendGroupAudioRoute, sendMessageToChannel, getChannelMessagesRoute, sendChannelFileRoute, sendChannelAudioRoute } from "../utilis/APIRoutes";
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
import { HiOutlineHashtag } from "react-icons/hi"
import { IoMdNotifications } from "react-icons/io";
import { message } from "antd";
function ChatContainer({ currentChat, currentUser, userDetails, socket, onlineUsers }) {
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
          console.log("response for group messages", response.data.users);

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

  // Effect for fetching messages for channels
  useEffect(() => {
    const fetchChannelMessages = async () => {
      try {
        if (!currentChat || !currentChat.isChannel) return;
        const response = await axios.get(
          `${getChannelMessagesRoute}/${currentChat._id}/${userDetails._id}`
        );

        console.log("response for channel messages", response);

        if (response.data.success) {
          setMessages(response.data.data);
          setUsers(response.data.participants);
          socket.current?.emit("join-channel", currentChat._id, userDetails._id);
        } else {
          alert(response.data.message);
          setMessages([]);
        }
      } catch (error) {
        console.error("Error fetching channel messages:", error);
      }
    };

    fetchChannelMessages();
  }, [currentChat, userDetails?._id]);

  // sending messages to one to one chat and group chat 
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
            chatName: currentChat.chatName,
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

  // Sending messages to channels
  const handleChannelMsg = async (msg) => {
    try {
      const response = await axios.post(sendMessageToChannel, {
        senderId: userDetails?._id,
        senderName: userDetails.username,
        channelId: currentChat._id,
        messageContent: msg,
      });

      console.log("channelId f", currentChat._id);

      console.log("response from channel message", response);

      if (response.status === 201) {
        socket.current.emit("send-channel-msg", {
          channelId: currentChat._id,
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
    } catch (error) {
      console.error("Error sending message to channel:", error);
      toast.error("Failed to send the message to the channel.");
    }
  };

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
      console.log("response from file", response);

      const Url = response.data.data.message.text;
      console.log("url", Url);

      const messageDetails = response.data.data.messageDetails;

      // console.log("messageDetails",messageDetails);

      if (currentChat.isGroupChat) {
        socket.current.emit("group-file-upload", {
          chatId: currentChat._id,
          chatName: currentChat.chatName,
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

  const handleChannelFile = async (sendChannelFile, date) => {
    const formData = new FormData();
    formData.append("files", sendChannelFile);
    formData.append("sender", userDetails?._id);
    formData.append("from", userDetails?.username);

    formData.append("channelId", currentChat._id);
    try {
      const response = await axios.post(`${sendChannelFileRoute}/get-channel-files`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      console.log("response from channel file", response);
      const Url = response.data.data.message.text;
      const messageDetails = response.data.data.messageDetails;
      socket.current.emit("channel-file-upload", {
        channelId: currentChat._id,
        from: userDetails?.username,
        Url,
        messageDetails,
        date: new Date(),
      });
      if (response.status === 200) {
        setMessages((prevMessages) => [
          ...prevMessages,
          { fromSelf: true, message: Url, messageDetails, date: new Date() },
        ]);
      }
    } catch (error) {
      console.log("error", error);
    }
  }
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

      console.log("response", response);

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

  const handleChannelAudio = async (blob) => {
    const base64Audio = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(blob);
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
    });

    const formData = {
      audio: base64Audio,
      sender: userDetails?._id,
      senderName: userDetails.username,
      channelId: currentChat._id,
    };

    try {
      const response = await axios.post(`${sendChannelAudioRoute}`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      console.log("response from channel audio", response);

      const Url = response.data.data.message.text;
      socket.current.emit("send-channel-msg", {
        channelId: currentChat._id,
        from: userDetails?.username,
        message: Url,
        date: new Date(),
      });
      if (response.status === 200) {
        setMessages((prevMessages) => [
          ...prevMessages,
          { fromSelf: true, message: Url, date: new Date() },
        ]);
      }
    } catch (error) {
      console.log("error", error);
    }
  }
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
        console.log("Current chat matches sender:", currentChat.username); // Log if current chat matches sender

        if (messageDetails) {
          console.log("Message exists, processing it."); // Log when message is present

          setArrivalMessage({
            fromSelf: false,
            message,
            messageDetails,
            date: new Date(),
          })

          new Notification(`New file from ${sender}`, {
            body: messageDetails.fileName || "You have received a new file.",
            icon: <IoMdNotifications />,
          });

        } else {
          console.error("messageDetails is missing or undefined"); // Log error when message is missing
        }
      } else {
        console.log("Current chat does not match sender or no current chat."); // Log if chat doesn't match
      }
    };


    const handleGroupFileReceive = ({ sender, message, chatId, chatName, messageDetails }) => {
      if (currentChat && currentChat._id === chatId) {
        // Find the user in the current chat
        const userInChat = users.find(
          (user) => user.userId._id === userDetails._id
        );

        // Check if the user has not left the group
        if (userInChat?.status !== "left") {
          if (messageDetails) {
            setArrivalMessage({
              fromSelf: false,
              sender: { username: sender },
              message,
              messageDetails,
              date: new Date(),
            });
          } else {
            console.error("messageDetails is missing or undefined");
          }
        } else {
          console.warn("User with status 'left' cannot receive file messages.");
        }
        new Notification(`New message from ${sender}`, {
          body: `Message in group "${chatName}": ${messageDetails.fileName}`,
          icon: <IoMdNotifications />,
        });
      }
    };

    const handleMessageToGroup = ({ message, sender, chatId, chatName }) => {
      if (currentChat._id === chatId) {
        console.log("currentChat._id === chatId", currentChat._id === chatId);
        const userInChat = users.find(
          (user) => user.userId._id === userDetails._id
        );
        if (userInChat?.status !== "left") {
          setArrivalMessage({
            fromSelf: false,
            message,
            sender: { username: sender },
            date: new Date(),
          });
        }
        new Notification(`New message from ${sender}`, {
          body: `Message in group "${chatName}": ${message}`,
          icon: <IoMdNotifications />,
        });
      }
    };

    const handleMessageToChannel = ({ message, sender, channelId }) => {
      console.log("channelId", channelId);
      console.log("currentChat._id", currentChat._id);

      if (currentChat && currentChat._id === channelId) {
        console.log("currentChat._id === channelId", currentChat._id === channelId);

        setArrivalMessage({
          fromSelf: false,
          message,
          sender: { username: sender },
          date: new Date(),
        });
      }
    }

    const handleChannelFileReceive = ({ sender, message, channelId }) => {
      if (currentChat && currentChat._id === channelId) {
        setArrivalMessage({
          fromSelf: false,
          message,
          sender: { username: sender },
          date: new Date(),
        });
      }
    }
    requestNotificationPermission();
    if (socket.current) {
      socket.current.on("group-file-receive", handleGroupFileReceive);
      socket.current.on("msg-recieve", handleMessage);
      socket.current.on("file-upload", handleFile);
      socket.current.on("group-msg-receive", handleMessageToGroup);
      socket.current.on("channel-msg-receive", handleMessageToChannel);
      socket.current.on("channel-file-receive", handleChannelFileReceive);
    }

    return () => {
      if (socket.current) {
        socket.current.off("group-file-receive", handleGroupFileReceive);
        socket.current.off("msg-recieve", handleMessage);
        socket.current.off("file-upload", handleFile);
        socket.current.off("group-msg-receive", handleMessageToGroup);
        socket.current.off("channel-msg-receive", handleMessageToChannel);
        socket.current.off("channel-file-receive", handleChannelFileReceive);
      }
    };
  }, [socket, currentChat, users, userDetails?._id]);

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
                <p className="text-xs text-end font-medium text-white p-0 pt-1">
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
                    <div class="flex justify-end text-sm text-white mt-2">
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
                <div className="flex justify-between items-center w-full text-xs text-white">
                  <p className="font-medium">{message.messageDetails?.files?.name || "Audio File"}</p>
                  <p className="text-white">{dateAndTime(message.date)}</p>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <div className="">
            <p className="cursor-pointer">{message.message}</p>
            <span className="text-xs text-grayAccent font-medium p-0">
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
        <div className={`relative flex flex-col xs:w-screen sm:w-[94%] xs:h-[101.5vh] xsm:h-[101vh] sm:h-[100vh] md:w-[100vw] md:ml-[2.8rem] lg:ml-14 xs:ml-8 sm:ml-6 pt-16 bg-chat-bg-2`}>
          <div className="flex items-center justify-between bg-[#2f3947] xs:p-2 md:p-4 border-b border-gray-300 xs:w-auto">
            <div className="flex items-center gap-4 xs:ml-10 md:ml-0">
              {currentChat.isGroupChat ? (
                currentChat?.profilePic ? (
                  <img
                    src={currentChat.profilePic}
                    alt="Group Profile"
                    className="w-10 h-10 rounded-full cursor-pointer"
                    onClick={() => setOpenGroupDetails(!openGroupDetails)}
                  />
                ) : (
                  <div>
                    <CgProfile
                      size={"2rem"}
                      className="text-white cursor-pointer"
                      onClick={() => setOpenGroupDetails(true)}
                    />
                  </div>
                )
              ) : currentChat.isChannel ? (
                currentChat?.channelPic ? (
                  <img
                    src={currentChat.channelPic}
                    alt="Channel Profile"
                    className="w-10 h-10 rounded-full cursor-pointer"
                  />
                ) : (

                  <HiOutlineHashtag size={"2rem"} className="text-white cursor-pointer" />

                )
              ) : currentChat?.profilePicture ? (
                <img
                  src={currentChat.profilePicture}
                  alt="Contact Profile"
                  className="w-10 h-10 rounded-full cursor-pointer"
                  onClick={() => setOpenContactDetails(!OpenContactDetails)}
                />
              ) : (
                <CgProfile
                  size={"2rem"}
                  className="text-white cursor-pointer"
                  onClick={() => setOpenContactDetails(true)}
                />
              )}

              <div>
                <h2 className="text-2xl font-semibold text-gray-50">
                  {currentChat.isGroupChat
                    ? currentChat.chatName
                    : currentChat.username ? currentChat.username : currentChat.name}
                </h2>
                <div className="text-xs italic">
                  {currentChat.isGroupChat ? null : onlineUsers?.some(
                    (user) => user?.userId === currentChat.username
                  ) ? (
                    <p className="text-green-400">online</p>
                  ) : (
                    <p className="text-gray-300">offline</p>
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
                      <div className="flex justify-center items-center text-center self-center md:py-2 xs:pb-1 rounded-md  px-2 text-sm xs:font-normal bg-gray-200 shadow">
                        <span>{formatDate(message.date)}</span>
                      </div>
                    </div>
                  )}
                  <div
                    ref={scrollRef}
                    key={uuidv4()}
                    className={`flex ${message.fromSelf ? "justify-end" : "justify-start"
                      } mb-4`}
                  >
                    <div
                      className={`relative md:max-w-[60%] xs:max-w-[50%] p-2 z-10 ṃd:text-xs xs:text-xs lg:text-xl rounded-2xl shadow-md break-words word-break break-all ${message.fromSelf ?
                        'bg-white text-gray-700 text-wrap shadow-xl ' : 'bg-gray-700 text-white text-wrap'}`}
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
            handleChannelMsg={handleChannelMsg}
            handleChannelAudio={handleChannelAudio}
            currentChat={currentChat}
            currentUser={currentUser}
            userDetails={userDetails}
            handleAudioFile={handleAudioFile}
            handleChannelFile={handleChannelFile}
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
    </>
  );
}

export default ChatContainer;
