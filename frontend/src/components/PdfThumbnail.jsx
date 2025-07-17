import { Worker, getDocument } from "pdfjs-dist";
import { useEffect, useState } from "react";


const PdfThumbnail = ({ fileUrl }) => {
    const [thumbnailUrl, setThumbnailUrl] = useState(null);


    useEffect(() => {
        const renderThumbnail = async () => {
            const pdf = await getDocument(fileUrl).promise;
            const page = await pdf.getPage(1);
            const viewport = page.getViewport({ scale: 1 });


            const canvas = document.createElement("canvas");
            canvas.width = viewport.width;
            canvas.height = viewport.height;


            const context = canvas.getContext("2d");
            const renderContext = {
                canvasContext: context,
                viewport,
            };
            await page.render(renderContext).promise;


            // Convert the canvas to a base64 image
            const thumbnail = canvas.toDataURL("image/png");
            setThumbnailUrl(thumbnail);
        };


        renderThumbnail();
    }, [fileUrl]);


    if (!thumbnailUrl) {
        return <div>_Loading thumbnail..._</div>;
    }


    return (
        <div>
            <img
                src={thumbnailUrl}
                alt="PDF Thumbnail"
                className="thumbnail"
                style={{ width: "100%", height: "auto", borderRadius: "8px"}}
            />
        </div>
    );
};


export default PdfThumbnail;
