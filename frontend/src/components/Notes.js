import React, { useState, useEffect, useCallback, Suspense, useRef } from "react";
import { Plus, Pin, Pencil, Trash2, StickyNote, X } from "lucide-react";
import axios from "axios";
import { host } from "../utilis/APIRoutes";
import NoteEditor from "./Add Note"
import ImageUploadCard from "./ImageUploadNote";
import NotePdfUpload from "./NotePdfUpload";
import PdfThumbnail from "../components/PdfThumbnail";
import { Worker } from "@react-pdf-viewer/core";
import "@react-pdf-viewer/core/lib/styles/index.css";
import "@react-pdf-viewer/thumbnail/lib/styles/index.css";
import { IconButton, EmptyState, ConfirmDialog, Skeleton } from "./ui";

const NOTES_PAGE_SIZE = 12;

function NoteCardSkeleton() {
  return (
    <div className="rounded-xl border border-rq-line bg-rq-panel p-4 flex flex-col gap-3">
      <Skeleton className="h-4 w-2/3" />
      <div className="space-y-2">
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-5/6" />
        <Skeleton className="h-3 w-2/3" />
      </div>
      <div className="flex items-center gap-2 pt-1">
        <Skeleton className="h-5 w-12 rounded-full" />
        <Skeleton className="h-5 w-12 rounded-full" />
      </div>
    </div>
  );
}

const Notes = ({ showNote,userDetails }) => {
  const [open, setOpen] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [showImageUpload, setShowImageUpload] = useState(false);
  const [showPdfUpload, setShowPdfUpload] = useState(false);
  const [notes, setNotes] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [editingNote, setEditingNote] = useState(null);
  const [pendingDeleteNote, setPendingDeleteNote] = useState(null);
  const [deletingNote, setDeletingNote] = useState(false);
  const [dropdownVisible, setDropdownVisible] = useState(false);
  const noteRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const sentinelRef = useRef(null);
  const inFlightRef = useRef(false);

  const fetchNotesPage = useCallback(
    async (targetPage = 1, { reset = false } = {}) => {
      if (!userDetails?._id || inFlightRef.current) return;
      inFlightRef.current = true;
      setError(null);
      if (reset || targetPage === 1) {
        setLoadingInitial(true);
      } else {
        setLoadingMore(true);
      }

      try {
        const response = await axios.get(
          `${host}/api/notes/getNotes/${userDetails._id}?page=${targetPage}&limit=${NOTES_PAGE_SIZE}`
        );
        const incoming = Array.isArray(response.data?.data) ? response.data.data : [];

        setNotes((prev) => {
          if (reset || targetPage === 1) return incoming;
          const seen = new Set(prev.map((n) => String(n._id)));
          const merged = [...prev];
          for (const item of incoming) {
            if (!seen.has(String(item._id))) {
              seen.add(String(item._id));
              merged.push(item);
            }
          }
          return merged;
        });
        setPage(targetPage);
        setHasMore(incoming.length === NOTES_PAGE_SIZE);
      } catch (err) {
        if (err?.response?.status === 404) {
          if (reset || targetPage === 1) {
            setNotes([]);
          }
          setHasMore(false);
        } else {
          setError("Could not load notes");
        }
      } finally {
        inFlightRef.current = false;
        setLoadingInitial(false);
        setLoadingMore(false);
      }
    },
    [userDetails?._id]
  );

  const fetchNotes = useCallback(() => {
    setPage(1);
    setHasMore(false);
    fetchNotesPage(1, { reset: true });
  }, [fetchNotesPage]);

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
  }, [userDetails?._id, fetchNotes]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    const root = scrollContainerRef.current;
    if (!sentinel || !root || !hasMore || loadingInitial || loadingMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMore && !loadingInitial && !loadingMore) {
          fetchNotesPage(page + 1);
        }
      },
      { root, rootMargin: "200px" }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadingInitial, loadingMore, page, fetchNotesPage]);

  const handleOpenNote = (note) => {
    if (!note) return;
    setEditingNote(note);
    if (note.image && !note.image.toLowerCase().endsWith("pdf")) {
      setShowImageUpload(true);
      setShowEditor(false);
    } else {
      setShowEditor(true);
      setShowImageUpload(false);
    }
  };

  const handleNoteSaved = useCallback(
    (savedNote, { isEdit } = {}) => {
      if (!savedNote || !savedNote._id) {
        fetchNotes();
        return;
      }
      setNotes((prev) => {
        if (isEdit) {
          return prev.map((n) =>
            String(n._id) === String(savedNote._id) ? savedNote : n
          );
        }
        const withoutDup = prev.filter(
          (n) => String(n._id) !== String(savedNote._id)
        );
        return [savedNote, ...withoutDup];
      });
    },
    [fetchNotes]
  );


  const handleDelete = async (noteId) => {
    try {
      await axios.delete(
        `${host}/api/notes/deleteNote/${userDetails?._id}/${noteId}`
      );
      setNotes((prev) => prev.filter((note) => note._id !== noteId));
    } catch (error) {
      console.error("Failed to delete note:", error);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteNote) return;
    setDeletingNote(true);
    try {
      await handleDelete(pendingDeleteNote._id);
      setPendingDeleteNote(null);
    } finally {
      setDeletingNote(false);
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
    <div className="absolute inset-0 z-10 bg-rq-panel flex flex-col rq-fade-in">
      <div className="h-16 px-6 border-b border-rq-line flex items-center justify-between shrink-0">
        <h1 className="text-lg font-semibold text-rq-text">Notes</h1>
        <div className="relative">
          <button
            type="button"
            className="inline-flex items-center gap-2 bg-rq-accent text-white rounded-lg px-3 py-2 text-sm font-medium hover:opacity-90 transition"
            onClick={() => setDropdownVisible(!dropdownVisible)}
          >
            <Plus size={16} />
            <span>New note</span>
          </button>
          {dropdownVisible && (
            <div className="absolute right-0 mt-2 w-40 bg-rq-elevated border border-rq-line shadow-xl rounded-xl py-1 z-20 rq-fade-in">
              <button
                type="button"
                className="block w-full text-left px-4 py-2 text-sm text-rq-text hover:bg-rq-hover"
                onClick={() => handleOptionClick("Write")}
              >
                Write
              </button>
              <button
                type="button"
                className="block w-full text-left px-4 py-2 text-sm text-rq-text hover:bg-rq-hover"
                onClick={() => handleOptionClick("Capture")}
              >
                Capture
              </button>
              <button
                type="button"
                className="block w-full text-left px-4 py-2 text-sm text-rq-text hover:bg-rq-hover"
                onClick={() => handleOptionClick("Attach")}
              >
                Attach
              </button>
            </div>
          )}
        </div>
      </div>

      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto rq-scroll p-6">
        {loadingInitial && notes.length === 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <NoteCardSkeleton key={idx} />
            ))}
          </div>
        ) : error && notes.length === 0 ? (
          <EmptyState
            icon={StickyNote}
            title="Could not load notes"
            hint="Please try again"
            action={
              <button
                type="button"
                onClick={fetchNotes}
                className="inline-flex items-center gap-2 bg-rq-accent text-white rounded-lg px-3 py-2 text-sm font-medium hover:opacity-90 transition"
              >
                Retry
              </button>
            }
          />
        ) : notes.length === 0 ? (
          <EmptyState
            icon={StickyNote}
            title="No notes yet"
            hint="Create a note to keep track of ideas and files"
            action={
              <button
                type="button"
                onClick={() => handleOptionClick("Write")}
                className="inline-flex items-center gap-2 bg-rq-accent text-white rounded-lg px-3 py-2 text-sm font-medium hover:opacity-90 transition"
              >
                <Plus size={16} />
                <span>New note</span>
              </button>
            }
          />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {notes.map((note, index) => (
                <div
                  key={note._id}
                  onClick={() => handleOpenNote(note)}
                  style={{
                    animationDelay: `${(index % 12) * 40}ms`,
                    animationFillMode: "both",
                  }}
                  className="rq-fade-in group rounded-xl border border-rq-line bg-rq-elevated p-4 hover:-translate-y-0.5 hover:shadow-md transition cursor-pointer flex flex-col gap-2.5"
                >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {note.isPinned && (
                      <Pin size={14} className="text-rq-accent shrink-0" />
                    )}
                    <h2 className="text-sm font-semibold text-rq-text truncate">
                      {note.title}
                    </h2>
                  </div>
                  <div
                    className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <IconButton
                      icon={Pencil}
                      label="Edit note"
                      size={15}
                      onClick={() => handleOpenNote(note)}
                      className="p-1.5"
                    />
                    <IconButton
                      icon={Trash2}
                      label="Delete note"
                      danger
                      size={15}
                      onClick={() => setPendingDeleteNote(note)}
                      className="p-1.5"
                    />
                  </div>
                </div>

                {note.description && (
                  <p className="text-xs text-rq-muted line-clamp-3">
                    {note.description}
                  </p>
                )}

                {note.image && note.image.toLowerCase().endsWith("pdf") ? (
                  <div
                    className="cursor-pointer rounded-lg overflow-hidden border border-rq-line"
                    onClick={(e) => {
                      e.stopPropagation();
                      const link = document.createElement("a");
                      link.href = note.image;
                      link.download = note.image.split("/").pop();
                      link.click();
                    }}
                  >
                    <Worker workerUrl="https://unpkg.com/pdfjs-dist@3.11.174/build/pdf.worker.min.js">
                      <Suspense fallback={<div className="p-3 text-xs text-rq-muted">Loading PDF...</div>}>
                        <PdfThumbnail fileUrl={note.image} />
                      </Suspense>
                    </Worker>
                  </div>
                ) : note.image ? (
                  <img
                    src={note.image}
                    alt="Note Media"
                    className="w-full h-36 object-cover rounded-lg border border-rq-line"
                  />
                ) : null}

                {note.tags?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {note.tags.map((tag, index) => (
                      <span
                        key={index}
                        className="bg-rq-accent-soft text-rq-accent text-xs rounded-full px-2 py-0.5"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                  <div className="text-[11px] text-rq-faint mt-auto pt-1">
                    {formatDate(note.date)}
                  </div>
                </div>
              ))}
              {loadingMore &&
                Array.from({ length: 3 }).map((_, idx) => (
                  <NoteCardSkeleton key={`more-${idx}`} />
                ))}
            </div>
            <div ref={sentinelRef} className="h-1 w-full" aria-hidden="true" />
          </>
        )}
      </div>

      {/* Note Editor */}
      {showEditor && (
        <div className="fixed inset-0 bg-black/50 z-[3000] flex justify-center items-center p-4">
          <div className="bg-rq-panel border border-rq-line rounded-2xl w-auto max-w-3xl relative shadow-xl">
            <IconButton
              icon={X}
              label="Close editor"
              className="absolute top-2 right-2"
              onClick={() => {
                setShowEditor(false);
                setEditingNote(null);
              }}
            />
            <NoteEditor
              userDetails={userDetails}
              note={editingNote}
              onSave={handleNoteSaved}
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
        <div className="fixed inset-0 bg-black/50 z-[3000] flex justify-center items-center p-4">
          <div className="bg-rq-panel border border-rq-line rounded-2xl w-auto max-w-3xl relative shadow-xl">
            <IconButton
              icon={X}
              label="Close image upload"
              className="absolute top-3 right-3"
              onClick={() => setShowImageUpload(false)}
            />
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
        <div className="fixed inset-0 bg-black/50 z-[3000] flex justify-center items-center p-4">
          <div className="bg-rq-panel border border-rq-line rounded-2xl w-full max-w-3xl relative shadow-xl">
            <IconButton
              icon={X}
              label="Close PDF upload"
              className="absolute top-3 right-3"
              onClick={() => setShowPdfUpload(false)}
            />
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

      <ConfirmDialog
        open={Boolean(pendingDeleteNote)}
        title="Delete this note?"
        message={`"${pendingDeleteNote?.title || "Untitled note"}" will be permanently deleted. This cannot be undone.`}
        confirmLabel="Delete"
        tone="danger"
        loading={deletingNote}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDeleteNote(null)}
      />
    </div>
  );
  
};

export default Notes;
