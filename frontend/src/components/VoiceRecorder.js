import React, { useRef, useState, useEffect } from 'react';
import MicRecorder from 'mic-recorder-to-mp3';
import { RiStopCircleLine } from "react-icons/ri";
import { IoMdMic } from "react-icons/io";
import { MdDelete } from "react-icons/md";

const VoiceRecorder = ({ handleMic, closeRecordModel, addAudioElement, audioFile }) => {
  const [isRecording, setIsRecording] = useState(false);
  const [blobUrl, setBlobUrl] = useState('');
  const [isBlocked, setIsBlocked] = useState(false);
  const [isPaused, setIsPaused] = useState(false); 
  const modalRef = useRef();
  
  const Mp3Recorder = useRef(new MicRecorder({ bitRate: 128 })).current;

  // Check for microphone permission
  useEffect(() => {
    navigator.mediaDevices.getUserMedia({ audio: true })
      .then(() => {
        // console.log('Permission Granted');
        setIsBlocked(false);
      })
      .catch(() => {
        //console.log('Permission Denied');
        setIsBlocked(true);
      });
  }, []);

  // Start recording
  const start = () => {
    if (isBlocked) {
      //console.log('Permission Denied');
    } else {
      Mp3Recorder
        .start()
        .then(() => {
          setIsRecording(true);
          setIsPaused(false); 
        })
        .catch((e) => console.error(e));
    }
  };

  // Pause recording (simulate by stopping and storing audio chunks)
  const pause = () => {
    if (isRecording && !isPaused) {
      Mp3Recorder
        .stop()
        .getMp3()
        .then(([buffer, blob]) => {
          const blobURL = URL.createObjectURL(blob);
          setBlobUrl(blobURL); // Save the current recording as paused
          setIsPaused(true);
          setIsRecording(false);
        })
        .catch((e) => console.error(e));
    }
  };

  // Resume recording (simulate by starting a new recording)
  const resume = () => {
    if (isPaused) {
      Mp3Recorder
        .start()
        .then(() => {
          setIsRecording(true);
          setIsPaused(false);
        })
        .catch((e) => console.error(e));
    }
  };

  // Stop recording
  const stop = () => {
    Mp3Recorder
      .stop()
      .getMp3()
      .then(([buffer, blob]) => {
        const blobURL = URL.createObjectURL(blob);
        setBlobUrl(blobURL);
        setIsRecording(false);
        setIsPaused(false);
        addAudioElement(blob); // Add audio element to the parent if needed
      })
      .catch((e) => console.error(e));
  };

  const deleteAudio = () => {
    setBlobUrl(null)
  }

  return (
    <div
      className={`fixed left-0 top-0 z-50 flex h-full min-h-screen w-full items-center justify-center bg-black/50 px-4 py-5 ${
        handleMic ? 'block' : 'hidden'
      }`}
    >
      <div ref={modalRef} className='md:px-17.5 w-[50rem] rounded-lg bg-white md:py-8 px-8 py-12'>
        {/* Recording Controls */}
        <div id="audio-container" className="flex flex-col space-y-8 items-center">
          {/* Pulsing Dot to indicate recording */}
          {isRecording && !isPaused && (
            <div className="flex items-center space-x-2">
              <div className="h-4 w-4 rounded-full bg-red-500 animate-ping"></div>
              <span className="text-red-500 font-semibold">Recording...</span>
            </div>
          )}

          <div className='flex flex-row gap-10'>
          {/* Record Button */}
          <button 
            onClick={start} 
            disabled={isRecording}>
                <IoMdMic className={`w-10 h-10 p-2 text-white font-semibold rounded-full shadow-md
              ${isRecording ? 'bg-gray-400 cursor-not-allowed' : 'bg-green-500 hover:bg-green-700'} transition-all`}/>
          </button>

          {/* Pause/Resume Button */}
          {/* {isRecording && !isPaused && (
            <button 
              onClick={pause} 
              className="px-6 py-3 bg-yellow-500 text-white font-semibold rounded-md shadow-md hover:bg-yellow-600 transition-all">
              Pause
            </button>
          )}
          {isPaused && (
            <button 
              onClick={resume} 
              className="px-6 py-3 bg-blue-500 text-white font-semibold rounded-md shadow-md hover:bg-blue-600 transition-all">
              Resume
            </button>
          )} */}

          {/* Stop Button */}
          <button 
            onClick={stop} 
            disabled={!isRecording}>
              <RiStopCircleLine className={`w-10 h-10 p-2 text-white font-semibold rounded-full shadow-md
              ${!isRecording ? 'bg-gray-400 cursor-not-allowed' : 'bg-red-500 hover:bg-red-600'} transition-all`}/>
          </button>
          

          {/* delete button */}
          {
            blobUrl ? (
              <button onClick={()=>deleteAudio()}>
            <MdDelete 
              className={`w-10 h-10 p-2 text-white font-semibold rounded-full shadow-md bg-red-500
              ${!isRecording ? 'bg-gray-400 cursor-not-allowed' : 'bg-red-500 hover:bg-red-600 cursor-allowed'}`} />
          </button>
            ) : ""
          }
          
          </div>
          
          {/* Audio Player */}
          {
            blobUrl ? (<audio src={blobUrl} controls className="w-full max-w-md h-12 rounded-md" />) : ""
          }
          
        </div>

        <div className="flex flex-row space-x-4 w-full mt-8">
          <button onClick={audioFile} className="w-full bg-blue-700 rounded-lg p-2 text-white hover:bg-opacity-90">
            Send
          </button>
          <button
            onClick={closeRecordModel}
            className="w-full bg-transparent border border-red-500 rounded-lg p-2 text-red hover:bg-opacity-90"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};

export default VoiceRecorder;
