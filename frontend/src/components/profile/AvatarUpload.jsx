import React, { useState, useRef, useEffect } from "react";
import axios from "axios";
import { Camera, Upload, X, Trash2, AlertCircle } from "lucide-react";
import { Avatar, Spinner } from "../ui";
import { updateUserDetails } from "../../utilis/APIRoutes";

const ALLOWED_MIME_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const ALLOWED_EXT_REGEX = /\.(jpe?g|png|webp)$/i;
const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

export default function AvatarUpload({
  user,
  displayName,
  dotColor,
  onUploaded,
}) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const fileInputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const clearSelection = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setProgress(0);
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const validateImageFile = (file) =>
    new Promise((resolve) => {
      if (!file) {
        resolve("No file selected.");
        return;
      }
      const mime = String(file.type || "").toLowerCase();
      if (!ALLOWED_MIME_TYPES.includes(mime) || !ALLOWED_EXT_REGEX.test(file.name)) {
        resolve("Please choose a JPG, JPEG, PNG, or WebP image.");
        return;
      }
      if (file.size > MAX_AVATAR_BYTES) {
        resolve("Image must be 5 MB or smaller.");
        return;
      }

      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        resolve({ ok: true, objectUrl });
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve("Selected file is not a valid or readable image.");
      };
      img.src = objectUrl;
    });

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");

    const result = await validateImageFile(file);
    if (typeof result === "string") {
      setError(result);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(result.objectUrl);
  };

  const handleUpload = async () => {
    if (!selectedFile || !user?._id || uploading) return;
    setUploading(true);
    setProgress(0);
    setError("");

    const formData = new FormData();
    formData.append("profilePicture", selectedFile);

    try {
      const response = await axios.post(
        `${updateUserDetails}/${user._id}`,
        formData,
        {
          headers: { "Content-Type": "multipart/form-data" },
          onUploadProgress: (evt) => {
            if (evt.total) {
              setProgress(Math.round((evt.loaded * 100) / evt.total));
            }
          },
        }
      );

      const updatedUser = response.data?.user;
      if (updatedUser) {
        window.dispatchEvent(
          new CustomEvent("rq-profile-updated", { detail: updatedUser })
        );
        onUploaded?.(updatedUser);
      }
      clearSelection();
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          "Failed to upload avatar. Please try again."
      );
    } finally {
      setUploading(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (!user?._id || uploading || !user?.profilePicture) return;
    setUploading(true);
    setError("");
    try {
      const response = await axios.post(`${updateUserDetails}/${user._id}`, {
        removeProfilePicture: true,
      });
      const updatedUser = response.data?.user;
      if (updatedUser) {
        window.dispatchEvent(
          new CustomEvent("rq-profile-updated", { detail: updatedUser })
        );
        onUploaded?.(updatedUser);
      }
      clearSelection();
    } catch (err) {
      setError(
        err?.response?.data?.message || "Failed to remove profile photo."
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-end gap-3 -mt-11">
        <div className="relative">
          <Avatar
            src={previewUrl || user?.profilePicture}
            name={displayName}
            size={88}
            online={true}
            dotColor={dotColor}
            className="ring-4 ring-rq-panel bg-rq-panel"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            aria-label="Change photo"
            className="absolute bottom-0 right-0 h-7 w-7 rounded-full bg-rq-accent text-white flex items-center justify-center shadow hover:opacity-90 transition disabled:opacity-50"
          >
            <Camera size={14} />
          </button>
        </div>

        <div className="flex items-center gap-1.5 pb-1">
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="text-xs font-medium px-2.5 py-1 rounded-lg bg-rq-panel border border-rq-line text-rq-text hover:bg-rq-hover transition disabled:opacity-50"
          >
            Change photo
          </button>
          {user?.profilePicture && !previewUrl && (
            <button
              type="button"
              disabled={uploading}
              onClick={handleRemovePhoto}
              aria-label="Remove photo"
              className="text-xs font-medium px-2 py-1 rounded-lg bg-rq-panel border border-rq-line text-rq-danger hover:bg-rq-hover transition inline-flex items-center gap-1 disabled:opacity-50"
            >
              <Trash2 size={12} />
              <span>Remove</span>
            </button>
          )}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        className="hidden"
        onChange={handleFileChange}
      />

      {previewUrl && (
        <div className="rounded-xl border border-rq-line bg-rq-panel p-3 space-y-2.5 rq-fade-in">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-rq-muted truncate">
              Preview: <strong className="text-rq-text">{selectedFile?.name}</strong>
            </span>
            <button
              type="button"
              disabled={uploading}
              onClick={clearSelection}
              aria-label="Cancel photo selection"
              className="text-rq-muted hover:text-rq-text disabled:opacity-50"
            >
              <X size={14} />
            </button>
          </div>

          {uploading && (
            <div className="w-full h-1.5 rounded-full bg-rq-elevated overflow-hidden">
              <div
                className="h-full bg-rq-accent transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={clearSelection}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-rq-elevated border border-rq-line text-rq-text hover:bg-rq-hover transition disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={handleUpload}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-rq-accent text-white hover:opacity-90 transition inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {uploading ? <Spinner size={13} /> : <Upload size={13} />}
              <span>{uploading ? `Uploading ${progress}%` : "Save photo"}</span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-1.5 text-xs text-red-500">
          <AlertCircle size={14} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
