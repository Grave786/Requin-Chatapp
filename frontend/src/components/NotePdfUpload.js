import React, { useState } from "react";
import { Upload } from "lucide-react";
import axios from "axios";
import { host } from "../utilis/APIRoutes";
import { ModalShell } from "./ui";

const NotePdfUpload = ({ userDetails, onPdfUploaded, onSave, onClose, onclose }) => {
  const handleClose = onClose || onclose;
  const [file, setFile] = useState(null); // State for uploaded file (image or PDF)
  const [isDragging, setIsDragging] = useState(false); // State for drag-over effect
  const [title, setTitle] = useState("");

  const handleFileUpload = (e) => {
    const selectedFile = e.target.files[0];
    if (selectedFile) {
      setFile(selectedFile); // Set the file object
    }
  };

  const handleDrop = (e) => {
    e.preventDefault(); // Prevent default behavior
    setIsDragging(false); // Remove drag-over effect
    const selectedFile = e.dataTransfer.files[0];
    if (selectedFile) {
      setFile(selectedFile); // Set the file object
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault(); // Allow drop
    setIsDragging(true); // Add drag-over effect
  };

  const handleDragLeave = () => {
    setIsDragging(false); // Remove drag-over effect
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!file) {
      alert("Please upload a file!");
      return;
    }

    const formData = new FormData();
    formData.append("image", file); 
    formData.append("title", title); 
    try {
      const response = await axios.post(
        `${host}/api/notes/addNoteFiles/${userDetails._id}`, // API endpoint
        formData,
        {
          headers: {
            "Content-Type": "multipart/form-data", // Important for file uploads
          },
        }
      );

      console.log("Note added successfully:", response.data);
      alert("Note added successfully!");
      onPdfUploaded(response.data.data.image); // Pass the image URL
      setFile(null);
      onSave() // Reset the file state after upload
      handleClose?.()
    } catch (error) {
      console.error("Error adding note:", error);
      alert("Error adding note. Please try again.");
    }
  };

  return (
    <ModalShell
      open={true}
      onClose={handleClose}
      title="Attach File Note"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleClose}
            className="bg-rq-elevated text-rq-text border border-rq-line rounded-lg px-4 py-2 text-sm font-medium hover:bg-rq-hover transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="bg-rq-accent text-white rounded-lg px-4 py-2 text-sm font-medium hover:opacity-90 transition"
          >
            Save Note
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="block text-sm text-rq-muted mb-1">Title</label>
          <input
            type="text"
            placeholder="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="h-10 w-full rounded-lg bg-rq-elevated border border-rq-line px-3 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
          />
        </div>

        <div
          className={`w-full h-60 rounded-xl border-2 border-dashed flex items-center justify-center relative transition ${
            isDragging
              ? "border-rq-accent bg-rq-accent-soft"
              : "border-rq-line bg-rq-elevated hover:border-rq-accent"
          }`}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
        >
          {file ? (
            <div className="absolute inset-2">
              {file.type.endsWith("pdf") ? (
                <iframe
                  src={URL.createObjectURL(file)}
                  title="PDF Preview"
                  className="w-full h-full rounded-lg"
                  frameBorder="0"
                />
              ) : (
                <img
                  src={URL.createObjectURL(file)}
                  alt="Uploaded File"
                  className="w-full h-full object-cover rounded-lg"
                />
              )}
            </div>
          ) : (
            <div className="text-center space-y-2 text-rq-muted">
              <Upload size={24} className="mx-auto text-rq-faint" />
              <p className="text-sm font-medium text-rq-text">Drag and drop file here</p>
              <label className="inline-block cursor-pointer text-xs font-medium text-rq-accent hover:underline">
                Choose a File to Upload
                <input
                  type="file"
                  className="hidden"
                  accept="image/*,application/pdf"
                  onChange={handleFileUpload}
                />
              </label>
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
};

export default NotePdfUpload;
