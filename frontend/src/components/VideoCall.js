import React, { useState, useEffect, useRef } from "react";
import Peer from "peerjs";
import axios from "axios";
import { HiVideoCamera } from "react-icons/hi2";
import { IoCall } from "react-icons/io5";
import { MdCallEnd, MdMic, MdMicOff } from "react-icons/md";
import { videoCallRoute } from "../utilis/APIRoutes";

const VideoCall = ({ currentChat, userDetails, socket, setMessages, setArrivalMessage }) => {
  const [videoPeerId, setVideoPeerId] = useState("");
  const [remoteVideoPeerIdUser, setRemoteVideoPeerIdUser] = useState(null);
  const [incomingVideoCalls, setIncomingVideoCalls] = useState([]);
  const [isCalling, setIsCalling] = useState(false);
  const [ongoingCall, setOngoingCall] = useState(false);
  const [openVideoCallWindow, setOpenVideoCallWindow] = useState(false);
  const [calleeVideoCall, setCalleeVideoCall] = useState(false);
  const peerVideoInstance = useRef(null);
  const currentVideoCalls = useRef(new Map());
  const [videoCallerName, setVideoCallerName] = useState("");
  const [videoCallInProgress, setVideoCallInProgress] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isRingtonePlaying, setIsRingtonePlaying] = useState(false)
  const videoConnectionRef = useRef(new Map());
  const localVideoStream = useRef(null);
  const remoteVideoRef = useRef(new Map());
  const currentUserVideoRef = useRef(null);
  const ringtoneRef = useRef(new Audio('ringtone.mp3'))
  const [participantStreams, setParticipantStreams] = useState([]);
  const [rejectedParticipants, setRejectedParticipants] = useState(new Set());
  const [participantsPickedUp, setParticipantsPickedUp] = useState(new Set());
  const [participantEndedCall, setParticipantEndedCall] = useState(new Set());
  console.log("rejectedParticipants", rejectedParticipants);
  console.log("participantsPickedUp", participantsPickedUp);
  console.log("participantEndedCall", participantEndedCall);



  useEffect(() => {
    if (userDetails._id) {
      const videoPeer = new Peer(userDetails._id);

      videoPeer.on("open", (id) => {
        setVideoPeerId(id);
      });

      videoPeer.on("call", (call) => {
        // Check if the caller is rejected
        if (rejectedParticipants.has(userDetails._id)) {
          // If the participant is rejected, ignore this incoming call
          console.log("Call from rejected participant, ignoring...");
          return;
        }

        // Handle call if it's not rejected
        if (call.peer !== videoPeerId && !currentVideoCalls.current.has(call.peer)) {
          setIncomingVideoCalls((prevCalls) =>
            prevCalls ? [...prevCalls, call] : [call]
          );
          playRingtone();
          setOpenVideoCallWindow(true);
        }
      });


      videoPeer.on("connection", (conn) => {
        conn.on("data", (data) => {
          if (data.type === "cancel") {
            handleEndCall("caller")
          } else if (data.type === "decline") {
            // setIncomingVideoCalls([]);
            // setVideoCallInProgress(false);
            // setIsCalling(false);
            // setParticipantStreams([]);
            handleEndCall("callee")
          }
        });
        videoConnectionRef.current = conn;
      });

      peerVideoInstance.current = videoPeer;
      return () => {
        videoPeer.destroy()
        stopRingtone()
      }
    }
  }, [userDetails._id, videoPeerId, rejectedParticipants]);

  const playRingtone = () => {
    ringtoneRef.current.loop = true; // Set ringtone to loop
    ringtoneRef.current.play();
    setIsRingtonePlaying(true);
  };

  const stopRingtone = () => {
    ringtoneRef.current.pause();
    ringtoneRef.current.currentTime = 0; // Reset ringtone to start
    setIsRingtonePlaying(false);
  };

  const initiateVideoCall = (remoteVideoPeerIdUser) => {
    navigator.mediaDevices
      .getUserMedia({ audio: true, video: true })
      .then((mediaStream) => {
        localVideoStream.current = mediaStream;

        if (currentUserVideoRef.current) {
          currentUserVideoRef.current.srcObject = mediaStream; // Display local video
        }

        if (currentChat.isGroupChat) {
          currentChat.users.forEach((member) => {
            if (member.userId._id !== userDetails._id) {
              const call = peerVideoInstance.current.call(
                member.userId._id,
                mediaStream
              );
              currentVideoCalls.current.set(member.userId._id, call);
              handleCallEvents(call);
              const conn = peerVideoInstance.current.connect(member.userId._id);
              videoConnectionRef.current.set(member.userId._id, conn);
              socket.current.emit("outgoing-group-video-call", {
                chatId: currentChat._id,
                from: userDetails?.username,
              });
            }
          });
        } else {
          if (remoteVideoPeerIdUser) {
            const call = peerVideoInstance.current.call(
              remoteVideoPeerIdUser,
              mediaStream
            );
            currentVideoCalls.current.set(remoteVideoPeerIdUser, call);
            handleCallEvents(call);
            const conn = peerVideoInstance.current.connect(
              remoteVideoPeerIdUser
            );
            videoConnectionRef.current = conn;

            socket.current.emit("outgoing-video-call", {
              from: userDetails.username,
              to: currentChat.username,
            });
          } else {
            // console.warn("You can't call yourself!");
          }
        }
        setVideoCallInProgress(true);
        setIsCalling(true);
      })
    //.catch((err) => console.error("Failed to get local stream", err));
  };

  const CloseVideoCallWindow = () => {
    setOpenVideoCallWindow(false);
    stopRingtone()
  };

  useEffect(() => {
    if (remoteVideoPeerIdUser) {
      initiateVideoCall(remoteVideoPeerIdUser);
    }
  }, [remoteVideoPeerIdUser]);

  const handleVideoCall = async () => {
    try {
      const response = await axios.post(videoCallRoute, {
        from: userDetails?.username,
        to: currentChat.username,
        message: "Video Call",
      });

      if (response.status === 201) {
        setMessages((prevMessages) => [
          ...prevMessages,
          { fromSelf: true, message: "Video Call", date: new Date() },
        ]);
      } else {
        //console.error("Failed to initiate Video call");
      }
    } catch (error) {
      //console.error("Error starting the Video call", error.message);
    }
  };

  const handleCallEvents = (call) => {
    call.on("stream", (remoteStream) => {
      if (currentChat.isGroupChat) {
        const memberId = call.peer;

        // Add or update the remote video element for the member
        if (!remoteVideoRef.current.has(memberId)) {
          const newVideoElement = document.createElement("video");
          newVideoElement.autoplay = true;
          newVideoElement.muted = memberId === userDetails._id; // Mute self
          newVideoElement.style.width = "100px";
          newVideoElement.style.height = "100px";

          const videoContainer = document.querySelector("#video-container");
          if (videoContainer) {
            videoContainer.appendChild(newVideoElement);
          }

          remoteVideoRef.current.set(memberId, newVideoElement);
        }

        const videoElement = remoteVideoRef.current.get(memberId);
        if (videoElement) {
          videoElement.srcObject = remoteStream;
        }

        // Relay this stream to other participants
        currentChat.users.forEach((participant) => {
          const participantId = participant.userId._id;

          if (participantId !== userDetails._id && participantId !== memberId && !currentVideoCalls.current.has(participantId)) {
            const newCall = peerVideoInstance.current.call(participantId, remoteStream);
            currentVideoCalls.current.set(participantId, newCall);
            handleCallEvents(newCall);
          }
        });

        // Update participant streams state
        setParticipantStreams((prevStreams) => {
          const existingStream = prevStreams.find((participant) => participant.peerId === memberId);
          if (!existingStream) {
            return [...prevStreams, { peerId: memberId, stream: remoteStream }];
          }
          return prevStreams;
        });
      } else {
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream; // Display remote video
        }

      }
    });

    call.on("close", () => {
      if (call.peer === userDetails._id) {
        setParticipantStreams((prevStreams) => prevStreams.filter((participant) => participant.peerId !== call.peer));

        // Handle the remote video element for the caller (A)
        const videoElement = remoteVideoRef.current.get(call.peer);
        if (videoElement) {
          videoElement.srcObject = null;
          videoElement.remove();
          remoteVideoRef.current.delete(call.peer);
        }
        setVideoCallInProgress(false)
        stopLocalStream();
        setIsCalling(false);
        currentVideoCalls.current.delete(call.peer);
      }
    });
  }

  const acceptIncomingCalls = () => {
    stopRingtone();
    navigator.mediaDevices
      .getUserMedia({ audio: true, video: true }) // Request audio and video
      .then((mediaStream) => {
        localVideoStream.current = mediaStream;

        if (currentUserVideoRef.current) {
          currentUserVideoRef.current.srcObject = mediaStream; // Display local video
        }

        incomingVideoCalls.forEach((call) => {
          if (!rejectedParticipants.has(call.peer)) {
            call.answer(mediaStream);
            handleCallEvents(call);
            setParticipantsPickedUp((prev) => new Set([...prev, call.peer]));
          }

        });
        setIncomingVideoCalls([]);
        setVideoCallInProgress(true);
        setOngoingCall(true);
      })
    //.catch((err) => console.error("Failed to get local stream", err));
  };

  const endCall = () => {
    console.log("Ending call triggered");

    stopRingtone();
    currentVideoCalls.current.forEach((call) => call.close());

    // Emit 'end-group-video-call' event to notify all participants
    if (currentChat.isGroupChat) {
      socket.current.emit("end-group-video-call", {
        from: userDetails.username,
        chatId: currentChat._id, // Group ID
      });
    } else {
      // For one-to-one call, notify the callee that the call has ended
      socket.current.emit("end-video-call", {
        from: userDetails.username,
        to: currentChat?.username,
      });
    }

    // If the video connection exists, send "cancel" signal to end call
    if (videoConnectionRef.current && typeof videoConnectionRef.current.send === "function") {
      videoConnectionRef.current.send({ type: "cancel" });
    }

    stopLocalStream();
    setIncomingVideoCalls([]);
    setVideoCallInProgress(false);
    setIsCalling(false);
    setOngoingCall(false);
    CloseVideoCallWindow();
    currentVideoCalls.current.clear();
    setParticipantStreams([]);
  };


  // Modify end call handling based on who ended the call
  const handleEndCall = (type) => {
    if (type === "caller") {
      // If the caller ends the call, close it for all if no one picked up yet
      if (participantsPickedUp.size === 0) {
        endCall();  // Close the call for everyone
      } else {
        // Otherwise, only the caller's call should be closed
        setParticipantEndedCall((prev) => new Set(prev.add(userDetails._id)));
        stopLocalStream();
        setVideoCallInProgress(false);
        setIsCalling(false);
        setOngoingCall(false);
        currentVideoCalls.current.delete(userDetails._id);
      }
    } else if (type === "callee") {
      rejectCall();
    }
  };

  const stopLocalStream = () => {
    if (localVideoStream.current) {
      localVideoStream.current.getTracks().forEach((track) => track.stop());
      localVideoStream.current = null;
    }
  };

  const rejectCall = () => {
    stopRingtone();
    if (incomingVideoCalls.length > 0) {
      incomingVideoCalls.forEach((call) => {
        // Add the ID of the participant rejecting the call (the callee) to the rejectedParticipants set
        setRejectedParticipants((prev) => {
          const updatedSet = new Set(prev);
          updatedSet.add(userDetails._id); // Use the callee's ID (userDetails._id)
          return updatedSet;
        });

        call.close();
      });

      // Emit the rejection event
      socket.current.emit("reject-video-call", {
        from: userDetails.username,
        to: currentChat?.username,
      });

      if (videoConnectionRef.current) {
        videoConnectionRef.current.send({ type: "decline" });
      }
      CloseVideoCallWindow();
    }
  };


  // UseEffect to process rejections properly
  useEffect(() => {
    // Ensure the rejection state is updated properly on initial call
    if (rejectedParticipants.size > 0) {
      incomingVideoCalls.forEach((call) => {
        if (rejectedParticipants.has(userDetails._id)) {
          call.close(); // Close rejected calls immediately
        }
      });
    }
  }, [rejectedParticipants]);



  useEffect(() => {
    const requestNotificationPermission = async () => {
      if ("Notification" in window) {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          //console.error("Notification permission denied");
        }
      }
    };

    const handleIncomingVideoCall = ({ from, to, message }) => {
      setVideoCallerName(from)

      if (currentChat && currentChat.username === from) {
        setCalleeVideoCall(true);
        setOpenVideoCallWindow(true);
        setArrivalMessage({
          fromSelf: false,
          message: "video call",
          date: new Date(),
        });

        new Notification(`Incoming video call from ${from}`, {
          body: "You are receiving a video call!",
        });
      } else {
        // console.log("Call is not for the current chat session");
      }
    };

    const handleVideoCallRejected = () => {
      setOpenVideoCallWindow(false);
      setCalleeVideoCall(false);
    };
    const handleGroupIncomingVideoCall = ({ from, chatId }) => {
      // Ensure that the incoming video call is for the current chat
      if (chatId === currentChat._id) {
        // If the call is from a rejected participant, ignore it
        if (rejectedParticipants.has(userDetails._id)) {
          console.log(`Call from ${from} is rejected, ignoring...`);
          return; // Do not display the incoming call if the caller is rejected
        }

        // Set the state to display the incoming video call window
        setCalleeVideoCall(true);
        setOpenVideoCallWindow(true);

        // Set the arrival message for the incoming call
        setArrivalMessage({
          fromSelf: false,
          message: "video call",
          date: new Date(),
        });

        // Show a notification for the incoming video call
        new Notification(`Incoming video call from ${from}`, {
          body: "You are receiving a video call!",
        });
      }
    };

    const handleVideoCallAccepted = () => {
      new Notification("video Call Accepted", {
        body: "The recipient has accepted your video call.",
      });
    };

    const handleEndVideoCall = () => {
      setOpenVideoCallWindow(false);
      stopRingtone()
    }
    const handleGroupVideoCallEnd = ({ chatId }) => {
      if (chatId === currentChat._id) {
        setOpenVideoCallWindow(false);    // Close the call window
        setVideoCallInProgress(false);
        setIsCalling(false);
        setParticipantStreams([]);
      }
    }

    requestNotificationPermission();

    if (socket.current) {
      socket.current.on("incoming-video-call", handleIncomingVideoCall);
      socket.current.on("video-call-rejected", handleVideoCallRejected);
      socket.current.on("Video-call-ended", handleEndVideoCall);
      socket.current.on("group-video-call-ended", handleGroupVideoCallEnd);
      socket.current.on("incoming-group-video-call", handleGroupIncomingVideoCall);
    }

    return () => {
      if (socket.current) {
        socket.current.off("incoming-video-call", handleIncomingVideoCall);
        socket.current.off("Video-call-rejected", handleVideoCallRejected);
        socket.current.off("Video-call-ended", handleEndVideoCall);
        socket.current.off("group-video-call-ended", handleGroupVideoCallEnd);
        socket.current.off("incoming-group-video-call", handleGroupIncomingVideoCall);
      }
    };
  }, [socket, currentChat]);

  //set mute functionality
  const toggleMute = () => {
    if (currentUserVideoRef.current) {
      const isAudioMuted = currentUserVideoRef.current.srcObject
        .getAudioTracks()[0]
        .enabled;
      currentUserVideoRef.current.srcObject.getAudioTracks()[0].enabled = !isAudioMuted
      setIsMuted(!isMuted)
    }
  };

  return (
    <>
      <div onClick={() => setOpenVideoCallWindow(true)} className="cursor-pointer">

        <HiVideoCamera
          className="w-8 h-8 cursor-pointer text-accentText hover:text-accent"
          onClick={() => {
            initiateVideoCall(currentChat._id);
            setRemoteVideoPeerIdUser(currentChat._id);
            handleVideoCall();
          }}
        />


      </div>

      {openVideoCallWindow && (
        <>
          <div
            className={`fixed inset-0 bg-black opacity-50 z-40 ${openVideoCallWindow || calleeVideoCall ? "block" : "hidden"
              }`}
          ></div>

          <div
            className={`fixed flex flex-col justify-center items-center top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 h-[40rem] backdrop-blur-lg bg-black/40 border border-darkSecondary z-[1000] md:w-[80%] xs:w-full transition-transform duration-700 ease-in-out rounded-lg shadow-lg p-4 ${openVideoCallWindow || calleeVideoCall ? "scale-100" : "scale-0"
              }`}
          >

            <div className="relative w-full h-full flex justify-center items-center border-2 border-white">

              {currentChat.isGroupChat ? (
                participantStreams.map((participant) => (
                  <video
                    key={participant.peerId}
                    ref={(videoElement) => {
                      if (videoElement) {
                        videoElement.srcObject = participant.stream;
                      }
                    }}
                    className="w-full h-full object-cover rounded-lg"
                    autoPlay
                  ></video>
                ))
              )
                : (
                  <video
                    ref={remoteVideoRef}
                    className="w-full h-full object-cover rounded-lg"
                    autoPlay
                  ></video>
                )}

              <div className="absolute md:bottom-10 xs:bottom-24 right-4 md:w-[14rem] md:h-[16rem] xs:w-[10rem] xs:h-[12rem] bg-slate-500 rounded-lg overflow-hidden border-2 border-white">
                <video
                  ref={currentUserVideoRef}
                  className="w-full h-full object-cover scale-x-[-1]"
                  autoPlay
                  muted
                ></video>
              </div>

              {/* Buttons tab over the remote video */}
              <div className="absolute items-center justify-center bottom-10 left-1/2 transform -translate-x-1/2 flex space-x-4">
                {!videoCallInProgress ? (
                  <div className="flex flex-row gap-20">
                    <IoCall
                      onClick={acceptIncomingCalls}
                      className="text-green-600 cursor-pointer bg-white rounded-full md:w-16 md:h-16 p-2 xs:mt-10 md:mt-0 xs:w-10 xs:h-10"
                      size={50}
                    />
                    <MdCallEnd
                      onClick={rejectCall}
                      className="text-red-600 cursor-pointer bg-white rounded-full md:w-16 md:h-16 p-2 xs:mt-10 md:mt-0 xs:w-10 xs:h-10"
                      size={50}
                    />
                  </div>
                ) : (
                  <div className="flex flex-row gap-20">
                    <button onClick={toggleMute}>
                      {isMuted ? (
                        <MdMicOff className="text-red-600 cursor-pointer bg-white rounded-full md:w-16 md:h-16 p-2 xs:mt-52 md:mt-0  xs:w-10 xs:h-10" size={50} />
                      ) : (
                        <MdMic className="text-greenAccent cursor-pointer bg-white rounded-full md:w-16 md:h-16 p-2 xs:mt-52 md:mt-0 xs:w-10 xs:h-10" size={50} />
                      )}
                    </button>
                    <MdCallEnd
                      onClick={endCall}
                      className="text-red-600 cursor-pointer bg-white rounded-full md:w-16 md:h-16 p-2 xs:mt-52 md:mt-0 xs:w-10 xs:h-10"
                      size={50}
                    />
                  </div>
                )}

              </div>
            </div>
          </div>
        </>
      )}
    </>
  );

};

export default VideoCall;