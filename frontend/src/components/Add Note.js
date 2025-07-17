import React, { useState, useEffect } from "react";
import axios from "axios";

const NoteEditor = ({ userDetails, onClose, note, onSave }) => {
  const [title, setTitle] = useState("");
  const [tags, setTags] = useState([]);
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (note) {
      setTitle(note.title || "");
      setTags(note.tags || []);
      setDescription(note.description || "");
    }
  }, [note]);

  const handleSave = async () => {
    // Ensure title and description are not empty before saving
    if (!title.trim() || !description.trim()) {
      console.error("Title or description cannot be empty");
      return;
    }

    const noteData = {
      title,
      description,
      tags,
    };

    console.log("Note Data to be saved:", noteData); // Log the data being sent

    try {
      if (note && note._id) {
        console.log("Editing an existing note with ID:", note._id); // Log the note ID
        const response = await axios.put(
          `http://localhost:5000/api/notes/editnotes/${userDetails._id}/${note._id}`,
          noteData
        );
        console.log("Edit note response:", response.data); // Log the response
      } else {
        console.log("Creating a new note for user ID:", userDetails._id); // Log the user ID
        const response = await axios.post(
          `http://localhost:5000/api/notes/addNote/${userDetails._id}`,
          noteData
        );
        console.log("Add note response:", response.data); // Log the response
      }
      console.log("Note saved successfully"); // Confirmation log
      onSave(); // Trigger parent callback after saving
      onClose(); // Close the editor
    } catch (error) {
      console.error("Error saving note:", error.message); // Log the error message
      console.error("Error details:", error.response?.data || error); // Log additional error details if available
    }
  };

  return (
    <div className="h-[40rem] lg:w-[30rem] flex flex-col bg-gray-100 p-4 md:p-8 mt-16">
      {/* Header Section */}
      <div className="flex items-center justify-between px-4 py-3 bg-blue-600 text-white rounded-md">
        <input
          type="text"
          placeholder="Enter a title..."
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full bg-transparent outline-none placeholder-gray-200 text-lg font-semibold"
        />
      </div>

      {/* Tags Section */}
      <div className="flex flex-col mt-4">
        <label className="text-sm font-medium text-gray-700">Tags</label>
        <input
          type="text"
          placeholder="Enter tags, comma separated"
          value={tags.join(", ")}
          onChange={(e) => setTags(e.target.value.split(",").map((tag) => tag.trim()))}
          className="w-full bg-gray-100 text-black rounded-md border border-gray-300 p-3 focus:outline-none focus:ring-2 focus:ring-blue-400"
        />
      </div>

      {/* Description Section */}
      <div className="flex-grow mt-4 bg-white shadow-md rounded-lg p-4">
        <textarea
          placeholder="Write your note here..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full h-80 md:h-80 bg-gray-100 text-black rounded-md border border-gray-300 p-3 resize-none focus:outline-none focus:ring-2 focus:ring-blue-400 overflow-auto scrollbar-hide"
        ></textarea>
      </div>

      {/* Footer Section */}
      <div className="flex items-center justify-end mt-4">
        <button
          className="bg-blue-500 text-white px-6 py-2 rounded-md hover:bg-blue-600 transition-all duration-200"
          onClick={handleSave}
        >
          Save Note
        </button>
      </div>
    </div>
  );
};

export default NoteEditor;
