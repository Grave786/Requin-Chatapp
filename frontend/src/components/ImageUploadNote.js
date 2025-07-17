import React, { useEffect, useState, useRef } from "react";
import axios from "axios";

const ImageUploadCard = ({ userDetails, onImageUploaded, onSave, onClose, note }) => {
  const [image, setImage] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [title, setTitle] = useState("");
  const [previewUrl, setPreviewUrl] = useState(null);

  // Create a ref for the file input
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (note) {
      setImage(note.image || null);
      setTitle(note.title || "");
      if (note.image) {
        setPreviewUrl(note.image);
      }
    }
  }, [note]);

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      setImage(file);
      setPreviewUrl(URL.createObjectURL(file));
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) {
      setImage(file);
      setPreviewUrl(URL.createObjectURL(file));
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleRemoveImage = () => {
    setImage(null);
    setPreviewUrl(null);
    // Use the file input ref to clear the input value
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
  
    if (!image) {
      alert("Please upload an image!");
      return;
    }
  
    const formData = new FormData();
    formData.append("image", image); // Include the new image
    formData.append("title", title); // Add the title to be updated
  
    let response; // Declare response here to ensure it's accessible in both blocks
  
    try {
      if (note && note._id) {
        response = await axios.put(
          `http://localhost:5000/api/notes/editnotes/${userDetails._id}/${note._id}`, // Update endpoint with user and note ID
          formData,
          {
            headers: {
              "Content-Type": "multipart/form-data",
            },
          }
        );
      } else {
        response = await axios.post(
          `http://localhost:5000/api/notes/addNoteFiles/${userDetails._id}`,
          formData,
          {
            headers: {
              "Content-Type": "multipart/form-data",
            },
          }
        );
      }
  
      alert("Note updated successfully!");
      onImageUploaded(response.data.imageUrl); 
      onSave(); 
      setImage(null); 
      setPreviewUrl(null); 
      onClose();
    } catch (error) {
      console.error("Error updating note:", error);
      alert("Error updating note. Please try again.");
    }
  };
  

  return (
    <div className="max-w-lg mx-auto h-[32rem] lg:w-[40rem] flex flex-col bg-white p-6 md:p-8 rounded-lg shadow-lg">
      {/* Title Input */}
      <div className="flex items-center justify-between px-4 py-3 bg-blue-600 text-white rounded-md mb-6">
        <input
          type="text"
          placeholder="Enter a title..."
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full bg-transparent outline-none placeholder-gray-200 text-lg font-semibold focus:ring-2 focus:ring-blue-400"
        />
      </div>

      {/* Drag and Drop Area */}
      <div
        className={`relative flex items-center justify-center border-2 transition-all ${
          isDragging
            ? "border-blue-500 bg-blue-50"
            : "border-dashed border-gray-300"
        } rounded-lg w-full h-80 mb-8 cursor-pointer hover:border-blue-400 hover:bg-blue-50`}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
      >
        {previewUrl ? (
          <div className="relative w-full h-full">
            <img
              src={previewUrl}
              alt="Uploaded Preview"
              className="w-full h-full object-cover rounded-lg"
            />
            <button
              onClick={handleRemoveImage}
              className="absolute top-2 right-2 bg-gray-800 text-white p-2 rounded-full"
            >
              X
            </button>
          </div>
        ) : (
          <div className="text-center text-gray-500">
            <p className="text-sm font-semibold">Drag and Drop File Here</p>
            <p className="text-xs text-gray-400">or</p>
            <label className="text-blue-500 underline cursor-pointer">
              Choose a File
              <input
                ref={fileInputRef}  
                type="file"
                className="hidden"
                accept="image/*"
                onChange={handleImageUpload}
              />
            </label>
          </div>
        )}
      </div>

      {/* Submit Button */}
      <button
        onClick={handleSubmit}
        className="w-full bg-blue-600 text-white py-3 rounded-lg hover:bg-blue-700 transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-blue-400"
      >
        Submit Note
      </button>
    </div>
  );
};

export default ImageUploadCard;
