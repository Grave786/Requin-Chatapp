import React, { useState, useEffect, useRef } from 'react';
import Peer from 'peerjs';
import axios from 'axios';
import { RxCross2 } from 'react-icons/rx';
import { IoCall } from "react-icons/io5";
import { MdCallEnd } from "react-icons/md";
import { CgProfile } from "react-icons/cg";
import { MdLocalPhone } from "react-icons/md";
import { voiceCallRoute } from '../utilis/APIRoutes';

const VoiceCall = ({ currentChat,
  userDetails,
  socket,
  setMessages,
  setArrivalMessage }) => {
  const [peerId, setPeerId] = useState('');
  const [remotePeerIdUser, setRemotePeerIdUser] = useState(null);
  const [incomingVoiceCalls, setIncomingVoiceCalls] = useState([]);
  const [callInProgress, setCallInProgress] = useState(false);
  const [openVoiceCallWindow, setOpenVoiceCallWindow] = useState(false);
  const [voiceCallerName, setVoiceCallerName] = useState(false);
  const [callerProfilePicture, setCallerProfilePicture] = useState();
  const [callDuration, setCallDuration] = useState(0);
  const [isRingtonePlaying, setIsRingtonePlaying] = useState(false)
  const localAudioStream = useRef(null);
  const audioRef = useRef(new Audio());
  const peerInstance = useRef(null);
  const currentCalls = useRef(new Map());
  const callTimerRef = useRef(null);
  const connectionRef = useRef(null);
  const ringtoneRef = useRef(new Audio('ringtone.mp3'))


  useEffect(() => {
    if (userDetails.username) {
      const voicePeer = new Peer(userDetails.username);

      voicePeer.on('open', (id) => {
        setPeerId(id);
      });

      voicePeer.on('call', (call) => {
        if (!currentCalls.current.has(call.peer)) {
          setIncomingVoiceCalls((prevCalls) => [...(Array.isArray(prevCalls) ? prevCalls : []), call]);
          setOpenVoiceCallWindow(true);
          setVoiceCallerName(call.peer);
          setRemotePeerIdUser(call.peer);
          playRingtone();
        }
      });

      voicePeer.on('connection', (conn) => {
        connectionRef.current = conn;
        conn.on('data', (data) => {
          if (data.type === 'call-ended-by-caller' || data.type === 'call-ended-by-callee') {
            endCall();
            // showNotification("Call Ended", data.type === 'call-ended-by-caller' ? 'The caller has ended the call.' : 'The callee has ended the call.');
          } else if (data.type === 'call-rejected') {
            endCall();
            // showNotification('Call Rejected', 'The recipient has rejected your voice call.');
          }

        });
      });

      peerInstance.current = voicePeer;

      return () => {
        voicePeer.destroy();
      };
    }
  }, [userDetails.username, peerId]);

  const playRingtone = () => {
    ringtoneRef.current.loop = true; // Set ringtone to loop
    ringtoneRef.current.play();
    setIsRingtonePlaying(true);
  };

  const stopRingtone = () => {
    ringtoneRef.current.pause();
    ringtoneRef.current.currentTime = 0;

    setIsRingtonePlaying(false);
  };

  const initiateAudioCall = (remotePeerId) => {
    if (!remotePeerId) {
      //console.warn("You can't call yourself!");
      return;
    }

    navigator.mediaDevices.getUserMedia({ audio: true })
      .then((mediaStream) => {
        localAudioStream.current = mediaStream;

        const call = peerInstance.current.call(remotePeerId, mediaStream);
        currentCalls.current.set(remotePeerId, call);
        handleCallEvents(call);

        // Establish the data connection
        const conn = peerInstance.current.connect(remotePeerId);
        connectionRef.current = conn;  // Store the data connection reference
        socket.current.emit("outgoing-voice-call", {
          from: userDetails?.username,
          to: currentChat.username,
          profilePicture: userDetails?.profilePicture,
        });

        setCallInProgress(true);
        startCallTimer();
      })
      .catch((err) => {
        //console.error('Failed to get local stream', err);
      });
  };

  const handleCallEvents = (call) => {
    call.on('stream', (remoteStream) => {
      audioRef.current.srcObject = remoteStream;
      audioRef.current.onloadedmetadata = () => {
        audioRef.current.play().catch((error) => {
          //console.error('Audio playback failed:', error);
        });
      };
    });

    call.on('close', () => {
      endCall();
      currentCalls.current.delete(call.peer);
    });
  };

  const acceptIncomingCalls = () => {
    stopRingtone();
    navigator.mediaDevices.getUserMedia({ audio: true })
      .then((mediaStream) => {
        localAudioStream.current = mediaStream;
        incomingVoiceCalls.forEach((call) => {
          call.answer(mediaStream);
          handleCallEvents(call);
        });
        setIncomingVoiceCalls([]);
        setCallInProgress(true);
        setRemotePeerIdUser(null);
        startCallTimer();

        const conn = peerInstance.current.connect(remotePeerIdUser);
        connectionRef.current = conn;

      })
      .catch((err) =>
        console.error('Failed to get local stream', err)
      );
  };

  const endCall = () => {
    // Notify the other party that the call is ending
    if (connectionRef.current) {
      const notificationType = callInProgress ? 'call-ended-by-caller' : 'call-ended-by-callee';
      connectionRef.current.send({ type: notificationType });
    }

    // Close all current calls
    currentCalls.current.forEach((call) => call.close());
    stopLocalAudioStream();
    audioRef.current.pause();
    audioRef.current.srcObject = null;
    setCallInProgress(false);
    setOpenVoiceCallWindow(false);
    stopCallTimer();
    setCallDuration(0);
    setIncomingVoiceCalls([]);
    currentCalls.current.clear();
    stopRingtone();
  };

  const startCallTimer = () => {
    callTimerRef.current = setInterval(() => {
      setCallDuration((prevDuration) => prevDuration + 1);
    }, 1000);
  };

  const stopCallTimer = () => {
    clearInterval(callTimerRef.current);
    callTimerRef.current = null;
  };

  const formatDuration = () => {
    const minutes = Math.floor(callDuration / 60);
    const seconds = callDuration % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  };

  const stopLocalAudioStream = () => {
    if (localAudioStream.current) {
      localAudioStream.current.getTracks().forEach((track) => track.stop());
      localAudioStream.current = null;
    }
  };


  const rejectCall = () => {
    stopRingtone()

    if (Array.isArray(incomingVoiceCalls)) {
      incomingVoiceCalls.forEach((call) => call.close());
    }


    if (connectionRef.current) {
      connectionRef.current.send({ type: 'call-rejected' });
    }

    socket.current.emit("reject-voice-call", {
      to: currentChat.username,
      from: userDetails?.username,
    });

    setIncomingVoiceCalls([]);
    setOpenVoiceCallWindow(false);
    stopLocalAudioStream();
    audioRef.current.pause();
    audioRef.current.srcObject = null;
  };


  const handleVoiceCall = async () => {
    try {
      const response = await axios.post(voiceCallRoute, {
        from: userDetails?.username,
        to: currentChat.username,
        message: "Voice Call",
      });

      if (response.status === 201) {
        setMessages((prevMessages) => [
          ...prevMessages,
          { fromSelf: true, message: "Voice Call", date: new Date() },
        ]);
      }
    } catch (error) {
      // console.error("Error starting the voice call", error.message);
    }
  };

  const closeVoiceCallWindow = () => {
    setOpenVoiceCallWindow(false);
  };

  useEffect(() => {
    const requestNotificationPermission = async () => {
      if ("Notification" in window) {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          //console.error("Notification permission denied");
        }
      }
    };

    const handleIncomingVoiceCall = ({ from, profilePicture }) => {
      setIncomingVoiceCalls(true);
      setOpenVoiceCallWindow(true);
      setCallerProfilePicture(profilePicture)
      if (currentChat && currentChat.username === from) {

        setArrivalMessage({
          fromSelf: false,
          message: "voice call",
          date: new Date(),
        });

        new Notification(`Incoming voice call from ${from}`, {
          body: "You are receiving a voice call!",
        });
      } else {
        // console.log("Call is not for the current chat session");
      }
    };

    const handleVoiceCallRejected = () => {
      setOpenVoiceCallWindow(false);

    };



    requestNotificationPermission();

    if (socket.current) {
      socket.current.on("incoming-voice-call", handleIncomingVoiceCall);
      socket.current.on("voice-call-rejected", handleVoiceCallRejected);

    }

    return () => {
      if (socket.current) {
        socket.current.off("incoming-voice-call", handleIncomingVoiceCall);
        socket.current.off("Voice-call-rejected", handleVoiceCallRejected);

      }
    };
  }, [socket, currentChat.username]);

  return (
    <>
      <div onClick={() => setOpenVoiceCallWindow(true)} className="cursor-pointer">

        {!currentChat.isGroupChat && (
          <MdLocalPhone
            className="w-8 h-8 text-accentText hover:text-accent"
            onClick={() => {
              initiateAudioCall(currentChat.username);
              handleVoiceCall();
            }}
          />
        )}
      </div>


      {openVoiceCallWindow && (
        <>
          <div className={`fixed inset-0 bg-black opacity-50 z-40`}></div>

          <div className={`fixed flex flex-col justify-center items-center top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 h-[30rem] bg-darkBackground z-[1000] md:w-[40%] xs:w-full rounded-lg shadow-lg p-4`}>
            <div className="flex justify-between items-center w-full px-5">
              <span className="text-2xl text-greenAccent">Voice Call</span>
              <RxCross2 className="text-white text-xl cursor-pointer" onClick={closeVoiceCallWindow} />
            </div>

            <div className="flex flex-col items-center justify-center my-12">
              {
                callerProfilePicture ? <img className="rounded-full w-32 h-32" src={callerProfilePicture} /> :
                  <CgProfile className="w-32 h-32 mb-4 text-greenAccent" />
              }
              <h2 className="text-white font-bold mb-2">{voiceCallerName}</h2>
              <h3 className="text-greenAccent mb-4">
                {callInProgress ? formatDuration() : '00:00'}
              </h3>
              <div className="flex justify-center space-x-4 mt-4">
                {!callInProgress ? (
                  <>
                    <IoCall onClick={acceptIncomingCalls} className="text-greenAccent cursor-pointer" size={50} />
                    <MdCallEnd onClick={rejectCall} className="text-red-600 cursor-pointer" size={50} />
                  </>
                ) : (
                  <MdCallEnd onClick={endCall} className="text-red-600 cursor-pointer" size={50} />
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
};

export default VoiceCall;
