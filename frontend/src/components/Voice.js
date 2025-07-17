import React, { useRef } from 'react';

const CustomAudioPlayer = ({ blobUrl }) => {
    const audioRef = useRef(null);

    const playAudio = () => {
        audioRef.current.play();
    };

    const pauseAudio = () => {
        audioRef.current.pause();
    };

    const stopAudio = () => {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
    };

    return (
        <div>
            <audio ref={audioRef} src={blobUrl} />
            <button onClick={playAudio}>Play</button>
            <button onClick={pauseAudio}>Pause</button>
            <button onClick={stopAudio}>Stop</button>
        </div>
    );
};

export default CustomAudioPlayer;
