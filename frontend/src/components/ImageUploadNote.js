import React, { useEffect, useState, useRef } from "react";
import { Upload, X } from "lucide-react";
import axios from "axios";
import { host } from "../utilis/APIRoutes";
import { ModalShell, IconButton } from "./ui";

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
          `${host}/api/notes/editnotes/${userDetails._id}/${note._id}`, // Update endpoint with user and note ID
          formData,
          {
            headers: {
              "Content-Type": "multipart/form-data",
            },
          }
        );
      } else {
        response = await axios.post(
          `${host}/api/notes/addNoteFiles/${userDetails._id}`,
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
    <ModalShell
      open={true}
      onClose={onClose}
      title={note && note._id ? "Update Image Note" : "Upload Image Note"}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="bg-rq-elevated text-rq-text border border-rq-line rounded-lg px-4 py-2 text-sm font-medium hover:bg-rq-hover transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="bg-rq-accent text-white rounded-lg px-4 py-2 text-sm font-medium hover:opacity-90 transition"
          >
            Submit Note
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="block text-sm text-rq-muted mb-1">Title</label>
          <input
            type="text"
            placeholder="Enter a title..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="h-10 w-full rounded-lg bg-rq-elevated border border-rq-line px-3 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
          />
        </div>

        <div
          className={`relative flex items-center justify-center border-2 border-dashed rounded-xl w-full h-64 transition cursor-pointer ${
            isDragging
              ? "border-rq-accent bg-rq-accent-soft"
              : "border-rq-line bg-rq-elevated hover:border-rq-accent"
          }`}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
        >
          {previewUrl ? (
            <div className="relative w-full h-full p-2">
              <img
                src={previewUrl}
                alt="Uploaded Preview"
                className="w-full h-full object-cover rounded-lg"
              />
              <IconButton
                icon={X}
                label="Remove image"
                onClick={handleRemoveImage}
                className="absolute top-3 right-3 bg-rq-panel border border-rq-line"
                size={16}
              />
            </div>
          ) : (
            <div className="text-center text-rq-muted space-y-2">
              <Upload size={24} className="mx-auto text-rq-faint" />
              <p className="text-sm font-medium text-rq-text">Drag and drop image here</p>
              <label className="inline-block text-xs font-medium text-rq-accent hover:underline cursor-pointer">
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
      </div>
    </ModalShell>
  );
};

export default ImageUploadCard;
