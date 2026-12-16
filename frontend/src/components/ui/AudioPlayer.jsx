import React, { useRef, useState, useEffect } from "react";
import { Play, Pause } from "lucide-react";

const SPEEDS = [1, 1.5, 2];

function formatSeconds(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

export function AudioPlayer({ src, compact = false, className = "" }) {
  const audioRef = useRef(null);
  const fixingDurationRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIndex, setSpeedIndex] = useState(0);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    fixingDurationRef.current = false;
  }, [src]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      if (audio) {
        audio.pause();
      }
    };
  }, []);

  const handleLoadedMetadata = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.duration === Infinity || Number.isNaN(audio.duration)) {
      fixingDurationRef.current = true;
      audio.currentTime = 1e101;
    } else {
      setDuration(audio.duration);
    }
  };

  const handleTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (fixingDurationRef.current) {
      fixingDurationRef.current = false;
      audio.currentTime = 0;
      if (Number.isFinite(audio.duration)) {
        setDuration(audio.duration);
      }
      setCurrentTime(0);
      return;
    }
    setCurrentTime(audio.currentTime);
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      setDuration(audio.duration);
    }
  };

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  };

  const handleSeek = (e) => {
    const audio = audioRef.current;
    const next = Number(e.target.value);
    if (audio && Number.isFinite(next)) {
      audio.currentTime = next;
      setCurrentTime(next);
    }
  };

  const cycleSpeed = () => {
    const nextIndex = (speedIndex + 1) % SPEEDS.length;
    setSpeedIndex(nextIndex);
    if (audioRef.current) {
      audioRef.current.playbackRate = SPEEDS[nextIndex];
    }
  };

  const hasValidDuration = Number.isFinite(duration) && duration > 0;
  const timeLabel = hasValidDuration
    ? `${formatSeconds(currentTime)} / ${formatSeconds(duration)}`
    : formatSeconds(currentTime);

  return (
    <div
      className={`rounded-xl border border-rq-line bg-rq-elevated flex items-center w-full ${
        compact ? "px-2.5 py-1.5 gap-2 max-w-xs" : "px-3 py-2 gap-3 max-w-sm"
      } ${className}`}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={handleTimeUpdate}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        className="hidden"
      />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? "Pause audio" : "Play audio"}
        className={`${
          compact ? "h-8 w-8" : "h-9 w-9"
        } shrink-0 rounded-full bg-rq-accent text-white flex items-center justify-center hover:opacity-90 transition`}
      >
        {isPlaying ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}
      </button>

      <input
        type="range"
        min={0}
        max={hasValidDuration ? duration : 0}
        step={0.1}
        value={hasValidDuration ? Math.min(currentTime, duration) : 0}
        onChange={handleSeek}
        disabled={!hasValidDuration}
        style={{ accentColor: "var(--rq-accent)" }}
        aria-label="Audio progress"
        className="flex-1 min-w-0 cursor-pointer h-1.5"
      />

      <span className="text-[11px] font-mono text-rq-muted whitespace-nowrap shrink-0">
        {timeLabel}
      </span>

      <button
        type="button"
        onClick={cycleSpeed}
        aria-label="Playback speed"
        className="rounded-md bg-rq-panel border border-rq-line px-1.5 py-0.5 text-[11px] font-medium text-rq-text hover:bg-rq-hover transition shrink-0"
      >
        {SPEEDS[speedIndex]}x
      </button>
    </div>
  );
}
