import React, { useRef, useState, useEffect } from 'react';
import MicRecorder from 'mic-recorder-to-mp3';
import { Mic, Square, Check, RotateCcw } from 'lucide-react';
import { ModalShell, AudioPlayer, Spinner } from './ui';

const WAVEFORM_HEIGHTS = [
  12, 20, 28, 16, 24, 32, 18, 26, 14, 30, 22, 16,
  28, 20, 32, 14, 24, 18, 28, 22, 16, 26, 18, 12,
];

const VoiceRecorder = ({ handleMic, closeRecordModel, addAudioElement, audioFile }) => {
  const [isRecording, setIsRecording] = useState(false);
  const [blobUrl, setBlobUrl] = useState('');
  const [isBlocked, setIsBlocked] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isSending, setIsSending] = useState(false);

  const Mp3Recorder = useRef(new MicRecorder({ bitRate: 128 })).current;

  // Check for microphone permission
  useEffect(() => {
    navigator.mediaDevices.getUserMedia({ audio: true })
      .then(() => {
        setIsBlocked(false);
      })
      .catch(() => {
        setIsBlocked(true);
      });
  }, []);

  // Local UI timer while recording
  useEffect(() => {
    if (!isRecording) return;
    setElapsedSeconds(0);
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isRecording]);

  useEffect(() => {
    if (!handleMic) {
      setBlobUrl('');
      setElapsedSeconds(0);
    }
  }, [handleMic]);

  const formatTimer = (secs) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  // Start recording
  const start = () => {
    if (isBlocked) {
      return;
    }
    setBlobUrl('');
    Mp3Recorder
      .start()
      .then(() => {
        setIsRecording(true);
        setIsPaused(false);
      })
      .catch((e) => console.error(e));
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
        addAudioElement(blob);
      })
      .catch((e) => console.error(e));
  };

  const deleteAudio = () => {
    setBlobUrl('');
    setElapsedSeconds(0);
  };

  const handleCancel = () => {
    if (isSending) return;
    if (isRecording) {
      try {
        Mp3Recorder.stop();
      } catch (e) {
        // Ignore stop errors on cancel
      }
      setIsRecording(false);
      setIsPaused(false);
    }
    setBlobUrl('');
    setElapsedSeconds(0);
    closeRecordModel?.();
  };

  const handleSend = async () => {
    if (!blobUrl || isRecording || isSending) return;
    setIsSending(true);
    try {
      await audioFile?.();
    } finally {
      setIsSending(false);
    }
  };

  return (
    <ModalShell
      open={Boolean(handleMic)}
      onClose={handleCancel}
      title="Voice message"
      width="max-w-md"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isSending}
            onClick={handleCancel}
            className="bg-rq-elevated text-rq-text border border-rq-line rounded-lg px-4 py-2 text-sm hover:bg-rq-hover transition disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!blobUrl || isRecording || isSending}
            onClick={handleSend}
            className="bg-rq-accent text-white rounded-lg px-4 py-2 text-sm font-medium inline-flex items-center gap-2 hover:opacity-90 transition disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isSending && <Spinner size={16} />}
            <span>Send</span>
          </button>
        </div>
      }
    >
      <div className="flex flex-col items-center gap-5 py-2">
        <div className="flex items-center justify-center gap-5">
          {blobUrl && !isRecording ? (
            <div className="flex flex-col items-center gap-2">
              <div className="h-20 w-20 rounded-full flex items-center justify-center bg-rq-accent-soft text-rq-accent">
                <Check size={30} />
              </div>
              <div className="flex items-center gap-2 text-sm">
                <span className="font-medium text-rq-text">Recorded</span>
                <span className="font-mono text-rq-muted">
                  {formatTimer(elapsedSeconds)}
                </span>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={isRecording ? stop : start}
              aria-label={isRecording ? "Stop recording" : "Start recording"}
              className={`h-20 w-20 rounded-full flex items-center justify-center text-white shadow-lg transition active:scale-[0.98] ${
                isRecording
                  ? 'bg-red-600 hover:bg-red-700 animate-pulse'
                  : 'bg-rq-accent hover:opacity-90'
              }`}
            >
              {isRecording ? <Square size={26} /> : <Mic size={30} />}
            </button>
          )}

          {isRecording && !isPaused && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-red-600 animate-pulse" />
                <span className="text-sm font-medium text-rq-text">
                  Recording...
                </span>
                <span className="text-sm font-mono text-rq-text">
                  {formatTimer(elapsedSeconds)}
                </span>
              </div>
              <div className="flex items-center gap-1 h-8" aria-hidden="true">
                {WAVEFORM_HEIGHTS.map((h, idx) => (
                  <div
                    key={idx}
                    style={{
                      height: `${h}px`,
                      animationDelay: `${(idx % 6) * 120}ms`,
                    }}
                    className="w-1 rounded-full bg-rq-accent animate-pulse"
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <p className="text-xs text-rq-muted text-center">
          Click the mic to start, click again to stop
        </p>

        {blobUrl && !isRecording && (
          <div className="w-full space-y-2 rq-fade-in">
            <AudioPlayer src={blobUrl} className="max-w-full" />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={deleteAudio}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-rq-muted hover:text-rq-text transition"
              >
                <RotateCcw size={14} />
                <span>Record again</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};

export default VoiceRecorder;
