import React, { useState } from "react";
import axios from "axios";

const NotePdfUpload = ({ userDetails, onPdfUploaded,onSave,onclose}) => {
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
        `http://localhost:5000/api/notes/addNoteFiles/${userDetails._id}`, // API endpoint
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
      onclose()
    } catch (error) {
      console.error("Error adding note:", error);
      alert("Error adding note. Please try again.");
    }
  };

  return (
    <div className="h-screen bg-[#e7efdb] flex flex-col">
      <div className="flex items-center justify-between px-4 py-2 bg-[#2f3e46] text-white">
        <input
          type="text"
          placeholder="Title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="flex-grow bg-transparent outline-none text-gray-200 placeholder-gray-400 text-lg"
        />
      </div>
      <div
        className={`w-full h-48 rounded-lg flex items-center justify-center relative ${
          isDragging ? "border-blue-500 bg-blue-100" : "border-dashed border-gray-400"
        }`}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
      >
        {file ? (
          <div className="absolute inset-0">
            {file.type.endsWith("pdf") ? (
              <iframe
                src={URL.createObjectURL(file)}
                title="PDF Preview"
                className="w-full h-full rounded-lg"
                frameBorder="0"
              />
            ) : (
              <img
                src={URL.createObjectURL(file)} // Use createObjectURL for images
                alt="Uploaded File"
                className="w-full h-full object-cover rounded-lg"
              />
            )}
          </div>
        ) : (
          <div className="text-center">
            <p className="text-gray-600">Drag and Drop File</p>
            <p className="text-gray-400">or</p>
            <label className="cursor-pointer text-blue-500 underline">
              Choose a File to Upload
              <input
                type="file"
                className="hidden"
                accept="image/*,application/pdf" // Accept both images and PDFs
                onChange={handleFileUpload}
              />
            </label>
          </div>
        )}
      </div>
      <div className="flex items-center justify-end px-4 py-2 bg-[#dde7cf] text-gray-700 border-t">
        <button
          className="bg-green-500 text-white px-4 py-2 rounded hover:bg-green-600 transition"
          onClick={handleSubmit}
        >
          Save Note
        </button>
      </div>
    </div>
  );
};

export default NotePdfUpload;
