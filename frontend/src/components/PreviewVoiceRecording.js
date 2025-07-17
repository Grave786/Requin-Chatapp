import React from 'react';
import { RxCross2 } from "react-icons/rx";
import { MdOutlineFileDownload } from "react-icons/md";


const PreviewVoiceRecording = ({openAudioRecording, ClosePreviewRecording, voiceRecordings, msgId}) => {
    return (
        <>
         <div className={`fixed inset-0 bg-black opacity-50 z-40 ${openAudioRecording ? "block" : "hidden"}`}></div>
     <div className={`fixed inset-0 flex justify-center items-center z-50 ${openAudioRecording ? 'block' : 'hidden'}`}>
         <div className="relative xs:h-[40rem] sm:h-[40rem] sm:w-[40rem] lg:w-[60rem] lg:h-[50rem] md:w-[40rem] md:h-[40rem] bg-[#fdfcf3] p-8 rounded-lg shadow-lg lg:ml-32 md:ml-40">
             
             <RxCross2 
                 size={"2rem"} 
                 onClick={ClosePreviewRecording} 
                 className='absolute text-black top-2 right-2 cursor-pointer bg-[#ffefdb] rounded-full'
             />
     
             {/* PDF content */}
             {
                 voiceRecordings.map((voiceRec, index) => (
                     msgId === voiceRec._id ? (
                         <div key={index} className="h-full flex flex-col scrollable-pdf-viewer">
                           <div className='flex flex-row justify-evenly'>
                           <h1 className='text-black text-2xl font-medium mb-4'>voice Recording</h1>
                           {/* <MdOutlineFileDownload size={"2rem"} className='text-black' onClick={() =>window.open(voiceRec.message.text)}/> */}
                           </div>
                             
                            <div className="flex justify-center items-center w-full mt-60">
                                <audio controls className="w-full max-w-md">
                                            <source src={voiceRec.message.text} type="audio/webm" />
                                </audio>
                            </div>
                         </div>
                     ) : null
                 ))
             }
         </div>
     </div>
        </>
         
       )
}

export default PreviewVoiceRecording