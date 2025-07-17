import React, { lazy, Suspense } from 'react';
import { RxCross2 } from "react-icons/rx";
import { Worker } from '@react-pdf-viewer/core';
import { SpecialZoomLevel } from '@react-pdf-viewer/core';
import '@react-pdf-viewer/core/lib/styles/index.css';
import '@react-pdf-viewer/thumbnail/lib/styles/index.css';
import { MdOutlineFileDownload } from "react-icons/md";

const LazyViewer = lazy(() =>
    import('@react-pdf-viewer/core').then((module) => ({ default: module.Viewer }))
);

const PreviewPdf = ({ openPdfFile, ClosePreviewPdf, pdfs, msgId }) => {
return (
        <>
            {/* Background overlay */}
            <div className={`fixed inset-0 bg-black opacity-50 z-50 ${openPdfFile ? "block" : "hidden"}`}></div>

            {/* PDF viewer modal */}
            <div className={`fixed inset-0 flex justify-center items-center z-50 ${openPdfFile ? 'block' : 'hidden'}`}>
                <div className="relative xs:h-[35rem] xs:w-[30rem] sm:h-[40rem] sm:w-[40rem] lg:w-[60rem] lg:h-[50rem] md:w-[40rem] md:h-[40rem] bg-[#fdfcf3] p-8 rounded-lg shadow-lg lg:ml-32 md:-ml-0.5">
                    {/* Close button */}
                    <RxCross2 
                        size={"2rem"} 
                        onClick={ClosePreviewPdf} 
                        className='absolute text-black top-2 right-2 cursor-pointer bg-[#ffefdb] rounded-full'
                    />

                    {/* PDF content */}
                    {
                        pdfs.map((pdf, index) => (
                            msgId === pdf._id ? (
                                <div key={index} className="h-full flex flex-col scrollable-pdf-viewer">
                                  <div className='flex flex-row justify-evenly'>
                                  <h1 className='text-black text-2xl font-medium mb-4'>Pdf File</h1>
                                  <MdOutlineFileDownload size={"2rem"} className='text-black' onClick={() =>window.open(pdf.message.text)}/>
                                  </div>
                                    
                                    {/* Scrollable PDF container */}
                                    <div className="h-full overflow-auto custom-pdf-container">
                                        <Worker workerUrl={`https://unpkg.com/pdfjs-dist@3.1.81/build/pdf.worker.min.js`}>
                                            <Suspense fallback={<div>Loading...</div>}>
                                                <LazyViewer 
                                                    fileUrl={pdf.message.text} 
                                                    defaultScale={SpecialZoomLevel.PageFit} 
                                                />
                                            </Suspense>
                                        </Worker>
                                    </div>
                                </div>
                            ) : null
                        ))
                    }
                </div>
            </div>
        </>
    );
};

export default PreviewPdf;
