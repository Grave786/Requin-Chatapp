import React from 'react';
import { RxCross2 } from "react-icons/rx";
import { MdOutlineFileDownload } from "react-icons/md";

const PreviewImages = ({openImgFile, ClosePreviewImg, images, msgId}) => {
   
  return (
   <>
    <div className={`fixed inset-0 bg-black opacity-50 z-40 ${openImgFile ? "block" : "hidden"}`}></div>
<div className={`fixed inset-0 flex justify-center items-center z-50 ${openImgFile ? 'block' : 'hidden'}`}>
    <div className="relative xs:h-[35rem] xs:w-[30rem] sm:h-[40rem] sm:w-[40rem] lg:w-[60rem] lg:h-[50rem] md:w-[40rem] md:h-[40rem] bg-[#fdfcf3] p-8 rounded-lg shadow-lg lg:ml-32 md:ml-40">
        
        <RxCross2 
            size={"2rem"} 
            onClick={ClosePreviewImg} 
            className='absolute text-black top-2 right-2 cursor-pointer bg-[#ffefdb] rounded-full'
        />

        {/* PDF content */}
        {
            images.map((img, index) => (
                msgId === img._id ? (
                    <div key={index} className="h-full flex flex-col scrollable-pdf-viewer">
                      <div className='flex flex-row justify-evenly'>
                      <h1 className='text-black text-2xl font-medium mb-4'>Image File</h1>
                      <MdOutlineFileDownload size={"2rem"} className='text-black' onClick={() =>window.open(img.message.text)}/>
                      </div>
                        
                        <div className="flex justify-center items-center">
                            <img src={img.message.text} className='md:h-[40rem] lg:w-[50rem] md:w-[40rem] xs:h-[28rem] xs:w-40'/>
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

export default PreviewImages