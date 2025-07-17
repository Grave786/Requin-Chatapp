import React, { useState, useEffect, Suspense, useRef } from "react";
import { FiEdit, FiTrash, FiX, FiPlus } from "react-icons/fi";
import axios from "axios";
import NoteEditor from "./Add Note"
import ImageUploadCard from "./ImageUploadNote";
import NotePdfUpload from "./NotePdfUpload";
import PdfThumbnail from "../components/PdfThumbnail";
import { Viewer, Worker } from "@react-pdf-viewer/core";
import "@react-pdf-viewer/core/lib/styles/index.css";
import "@react-pdf-viewer/thumbnail/lib/styles/index.css";
const Notes = ({ showNote,userDetails }) => {
  const [open, setOpen] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [showImageUpload, setShowImageUpload] = useState(false);
  const [showPdfUpload, setShowPdfUpload] = useState(false);
  const [notesData, setNotesData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [editingNote, setEditingNote] = useState(null);
  const [dropdownVisible, setDropdownVisible] = useState(false);
  const noteRef = useRef(null);

  //
  const fetchNotes = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await axios.get(
        `http://localhost:5000/api/notes/getNotes/${userDetails?._id}`
      );

      console.log("response", response);

      setNotesData(response.data.data || []);
    } catch (err) {
      setError("Error fetching notes.");
    } finally {
      setLoading(false);
    }
  };

  const handleClickOutside = (event) => {
    if (noteRef.current && !noteRef.current.contains(event.target)) {
      setOpen(false);
    }
  };

  useEffect(() => {
    if (open) {
        document.addEventListener('mousedown', handleClickOutside);
    } else {
        document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [open]);

  useEffect(() => {
    if (userDetails?._id) {
      fetchNotes();
    }
  }, [userDetails?._id]);

  const fetchNoteById = async (noteId) => {
    try {
      const response = await axios.get(
        `http://localhost:5000/api/notes/getNoteById/${noteId}`
      );
      setEditingNote(response.data.data);

      if (response.data.data?.image) {
        // If the note contains an image, open the Image Upload form
        setShowImageUpload(true);
        setShowEditor(false);
      } else {
        // Otherwise, open the Note Editor
        setShowEditor(true);
        setShowImageUpload(false);
      }
    } catch (error) {
      console.error("Failed to fetch note by ID:", error);
    }
  };


  const handleDelete = async (noteId) => {
    try {
      await axios.delete(
        `http://localhost:5000/api/notes/deleteNote/${userDetails?._id}/${noteId}`
      );
      setNotesData(notesData.filter((note) => note._id !== noteId));
    } catch (error) {
      console.error("Failed to delete note:", error);
    }
  };

  const formatDate = (date) => new Date(date).toLocaleString();

  const handleOptionClick = (option) => {
    if (option === "Write") {
      setShowEditor(true);
      setEditingNote(null);
      setShowImageUpload(false);
      setOpen(true)
    } else if (option === "Capture") {
      setShowImageUpload(true);
      setEditingNote(null);
      setShowEditor(false);
    } else if (option === "Attach") {
      setShowPdfUpload(true);
      setEditingNote(null);
      setShowEditor(false);
    }
    setDropdownVisible(false);
  };

  const handleImageUploaded = (imageUrl) => {
    //console.log("Image URL received from child component:", imageUrl);
    fetchNotes();
  };
  const handlePdfUploaded = (fileUrl) => {
    //console.log("PDF URL received from child component:", fileUrl);
    fetchNotes();
    //console.log("Updated notesData:", notesData); 
  };

  return (
    <>
      <div
  className={`absolute top-1/2 pl-[3rem] transform -translate-x-1/2 -translate-y-1/2 w-full h-screen bg-accent text-foreground text-white z-20 transition-transform pt-[4.3rem] overflow-y-auto hide-scrollbar ${
    showNote ? "translate-x-0" : "-translate-x-full"
  } flex flex-col shadow-lg rounded-lg`}
>
        <div className="p-4 h-full overflow-y-auto scrollbar-thin scrollbar-thumb-gray-400 scrollbar-track-gray-200">
          <h1 className="text-2xl font-bold text-gray-800 mb-10 flex justify-between items-center">
            My Notes
            <div className="relative">
              <button
                className="bg-blue-500 text-white p-3 rounded-full hover:bg-blue-600 scale-105 transition"
                onClick={() => setDropdownVisible(!dropdownVisible)}
                title="Add Note"
              >
                <FiPlus size={24} />
              </button>
              {dropdownVisible && (
                <div className="absolute right-0 mt-2 w-40 bg-white border border-gray-200 shadow-lg rounded-md z-10">
                  <button
                    className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                    onClick={() => handleOptionClick("Write")}
                  >
                    Write
                  </button>
                  <button
                    className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                    onClick={() => handleOptionClick("Capture")}
                  >
                    Capture
                  </button>
                  <button
                    className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                    onClick={() => handleOptionClick("Attach")}
                  >
                    Attach
                  </button>
                </div>
              )}
            </div>
          </h1>
          {loading && <div className="text-center">Loading...</div>}
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
            {notesData.map((note) => (
              <div
                key={note._id}
                onClick={() => fetchNoteById(note._id)}
                className="md:ml-9 shadow-lg rounded-lg p-6 bg-white border border-gray-200 hover:shadow-2xl transition-shadow duration-300 h-80 w-80 overflow-hidden cursor-pointer"
              >
                <div className="flex justify-between items-center mb-3">
                  <h2 className="text-lg font-semibold text-gray-800">{note.title}</h2>
                  <div
                    className="flex space-x-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      className="text-red-500 hover:text-red-700"
                      onClick={() => handleDelete(note._id)}
                      title="Delete Note"
                    >
                      <FiTrash size={18} />
                    </button>
                  </div>
                </div>
                <p className="text-sm text-gray-600 mb-4">{note.description}</p>
                

                {note.image && note.image.toLowerCase().endsWith("pdf") ? (
                  <div className="text-sm text-gray-600 mb-4 relative">
                    <div
                      className="cursor-pointer"
                      onClick={() => {
                        const link = document.createElement("a");
                        link.href = note.image;
                        link.download = note.image.split("/").pop();
                        link.click();
                      }}
                    >
                      <Worker workerUrl="https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js">
                        <Suspense fallback={<div>Loading PDF...</div>}>
                          <PdfThumbnail fileUrl={note.image} />
                        </Suspense>
                      </Worker>
                    </div>
                  </div>
                ) : (
                  <img
                    src={note.image}
                    alt="Note Media"
                    className="w-full h-auto rounded-md mb-4"
                  />
                )}
                <div className="flex flex-wrap gap-2 mb-4">
                  {note.tags?.map((tag, index) => (
                    <span
                      key={index}
                      className="px-3 py-1 text-xs bg-blue-100 text-blue-700 rounded-full"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                <div className="text-xs text-gray-500">{formatDate(note.date)}</div>
              </div>
            ))}
            {!loading && notesData.length === 0 && !error && (
              <div className="text-center text-gray-600">No notes available.</div>
            )}
          </div>
        </div>
  
        {/* Note Editor */}
        {showEditor && (
          <div className="fixed inset-0 bg-black bg-opacity-30 z-[3000] flex justify-center items-center">
            <div className="bg-white rounded-lg w-auto max-w-3xl relative">
              <button
                className="absolute top-2 right-2 mt-0 text-black hover:text-gray-700"
                onClick={() => {
                  setShowEditor(false);
                  setEditingNote(null);
                }}
              >
                <FiX size={24} />
              </button>
              <NoteEditor
                userDetails={userDetails}
                note={editingNote}
                onSave={fetchNotes}
                onClose={() => {
                  setShowEditor(false);
                  setEditingNote(null);
                }}
              />
            </div>
          </div>
        )}
  
        {/* Image Upload */}
        {showImageUpload && (
          <div className="fixed inset-0 bg-black bg-opacity-30 z-[3000] flex justify-center items-center">
            <div className="bg-white rounded-lg w-auto max-w-3xl relative">
              <button
                className="absolute top-3 right-3 text-gray-500 hover:text-gray-700"
                onClick={() => setShowImageUpload(false)}
              >
                <FiX size={24} />
              </button>
              <ImageUploadCard
                userDetails={userDetails}
                note={editingNote}
                onSave={fetchNotes}
                onClose={() => {
                  setShowImageUpload(false);
                  setEditingNote(null);
                }}
                onImageUploaded={handleImageUploaded}
              />
            </div>
          </div>
        )}
  
        {/* PDF Upload */}
        {showPdfUpload && (
          <div className="fixed inset-0 bg-black bg-opacity-30 z-[3000] flex justify-center items-center">
            <div className="bg-white rounded-lg w-full max-w-3xl relative">
              <button
                className="absolute top-3 right-3 text-gray-500 hover:text-gray-700"
                onClick={() => setShowPdfUpload(false)}
              >
                <FiX size={24} />
              </button>
              <NotePdfUpload
                userDetails={userDetails}
                onSave={fetchNotes}
                onClose={() => {
                  setShowPdfUpload(false);
                  setEditingNote(null);
                }}
                onPdfUploaded={handlePdfUploaded}
              />
            </div>
          </div>
        )}
      </div>

    </>
  );
  
};

export default Notes;
