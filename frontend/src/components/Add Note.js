import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import { Check, AlertCircle } from "lucide-react";
import { host } from "../utilis/APIRoutes";
import { ModalShell, Spinner } from "./ui";

const NoteEditor = ({ userDetails, onClose, note, onSave }) => {
  const [title, setTitle] = useState("");
  const [tags, setTags] = useState([]);
  const [description, setDescription] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState("idle"); // "idle" | "saving" | "saved" | "error"
  const [saveError, setSaveError] = useState("");
  const initializedRef = useRef(false);

  const draftKey = `rq-note-draft:${userDetails?._id || "anon"}:${note?._id || "new"}`;

  useEffect(() => {
    let restored = null;
    try {
      const raw = sessionStorage.getItem(draftKey);
      if (raw) restored = JSON.parse(raw);
    } catch {
      restored = null;
    }

    if (restored && (restored.title || restored.description || restored.tags?.length)) {
      setTitle(restored.title || "");
      setTags(Array.isArray(restored.tags) ? restored.tags : []);
      setDescription(restored.description || "");
    } else if (note) {
      setTitle(note.title || "");
      setTags(Array.isArray(note.tags) ? note.tags : []);
      setDescription(note.description || "");
    } else {
      setTitle("");
      setTags([]);
      setDescription("");
    }
    initializedRef.current = true;
  }, [note, draftKey]);

  // Debounced local draft preservation so unsaved edits survive navigation
  useEffect(() => {
    if (!initializedRef.current) return;
    const timer = setTimeout(() => {
      try {
        if (!title && !description && tags.length === 0) {
          sessionStorage.removeItem(draftKey);
        } else {
          sessionStorage.setItem(
            draftKey,
            JSON.stringify({ title, description, tags })
          );
        }
      } catch {
        // ignore storage quota errors
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [title, description, tags, draftKey]);

  const clearDraft = () => {
    try {
      sessionStorage.removeItem(draftKey);
    } catch {
      // ignore
    }
  };

  const handleCancel = () => {
    if (isSaving) return;
    clearDraft();
    onClose?.();
  };

  const handleSave = async () => {
    if (isSaving) return;
    if (!title.trim() || !description.trim()) {
      setSaveStatus("error");
      setSaveError("Title and description are required.");
      return;
    }

    setIsSaving(true);
    setSaveStatus("saving");
    setSaveError("");

    const cleanTags = tags.map((t) => String(t).trim()).filter(Boolean);
    const noteData = {
      title: title.trim(),
      description: description.trim(),
      tags: cleanTags,
    };

    try {
      const isEdit = Boolean(note && note._id);
      const response = isEdit
        ? await axios.put(
            `${host}/api/notes/editnotes/${userDetails._id}/${note._id}`,
            noteData
          )
        : await axios.post(
            `${host}/api/notes/addNote/${userDetails._id}`,
            noteData
          );

      const savedNote = response.data?.data;
      clearDraft();
      setSaveStatus("saved");
      if (onSave) {
        onSave(savedNote, { isEdit });
      }
      onClose?.();
    } catch (error) {
      setSaveStatus("error");
      setSaveError(
        error?.response?.data?.message ||
          error?.response?.data?.error ||
          "Could not save note. Please retry."
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalShell
      open={true}
      onClose={() => {
        if (!isSaving) onClose?.();
      }}
      title={note && note._id ? "Edit Note" : "New Note"}
      footer={
        <div className="flex items-center justify-between gap-3">
          <div className="text-xs flex items-center gap-1.5 min-w-0">
            {saveStatus === "saving" && (
              <>
                <Spinner size={13} />
                <span className="text-rq-muted">Saving...</span>
              </>
            )}
            {saveStatus === "saved" && (
              <>
                <Check size={14} className="text-rq-accent" />
                <span className="text-rq-accent font-medium">Saved</span>
              </>
            )}
            {saveStatus === "error" && (
              <>
                <AlertCircle size={14} className="text-red-500 shrink-0" />
                <span className="text-red-500 truncate">{saveError}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isSaving}
              onClick={handleCancel}
              className="bg-rq-elevated text-rq-text border border-rq-line rounded-lg px-4 py-2 text-sm font-medium hover:bg-rq-hover transition disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSave}
              className="bg-rq-accent text-white rounded-lg px-4 py-2 text-sm font-medium hover:opacity-90 transition inline-flex items-center gap-2 disabled:opacity-60"
            >
              {isSaving && <Spinner size={14} />}
              <span>{saveStatus === "error" ? "Retry Save" : "Save Note"}</span>
            </button>
          </div>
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
            onChange={(e) => {
              setTitle(e.target.value);
              if (saveStatus === "error") setSaveStatus("idle");
            }}
            className="h-10 w-full rounded-lg bg-rq-elevated border border-rq-line px-3 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-sm text-rq-muted mb-1">Tags</label>
          <input
            type="text"
            placeholder="Enter tags, comma separated"
            value={tags.join(", ")}
            onChange={(e) => setTags(e.target.value.split(",").map((tag) => tag.trim()))}
            className="h-10 w-full rounded-lg bg-rq-elevated border border-rq-line px-3 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-sm text-rq-muted mb-1">Description</label>
          <textarea
            rows={7}
            placeholder="Write your note here..."
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              if (saveStatus === "error") setSaveStatus("idle");
            }}
            className="w-full rounded-lg bg-rq-elevated border border-rq-line p-3 text-sm text-rq-text placeholder:text-rq-faint resize-none focus:border-rq-accent focus:outline-none rq-scroll"
          />
        </div>
      </div>
    </ModalShell>
  );
};

export default NoteEditor;
