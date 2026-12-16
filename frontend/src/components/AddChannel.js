import React, { useState } from "react";
import { Globe, Lock, Camera, X, Check, Users } from "lucide-react";
import axios from "axios";
import { host } from "../utilis/APIRoutes";
import { ModalShell, Avatar, Spinner, EmptyState } from "./ui";
const CreateChannel = ({
  OpenChannelDetails,
  closeChannelDetails,
  userDetails,socket,onChannelCreated,setChannelChats
}) => {
  const [participants, setParticipants] = useState([]);
  const [newParticipant, setNewParticipant] = useState("");
  const [image, setImage] = useState(null);
  const [searchResults, setSearchResults] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [channelName,setChannelName]=useState("")
  const[description,setDescription] = useState("")
  const[privacy,setPrivacy]= useState("public")
  const [error, setError] = useState("");
  
  const handleCreateChannel = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const response = await axios.post(
        `${host}/api/channel/add-channel/${userDetails._id}`,
        {
          name: channelName,
          description,
          privacy, // Include the privacy field in the payload
          participants: participants.map((p) => p._id),
        }
      )
  
      if (response.status === 201) {
        const { status, _id: channelId } = response.data.data;
  
        if (status === "pending") {
          socket.current.emit("channel-approval-request", {
            channelId,
            channelName,
            createdBy: userDetails.username,
            creatorRole: userDetails.role,
          });
          alert("Channel created successfully! Awaiting admin approval.");
        } else if (status === "approved") {
          alert("Channel created successfully.");
        }

        
        // Notify the parent component if a callback is provided
        if (onChannelCreated) {
          onChannelCreated(response.data.data); // Pass the channel data to the parent
        }
  
        closeChannelDetails(); // Close the modal or form
      }
    } catch (error) {
      console.error(error);
      setError("Failed to create the channel. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };
  
 const handleAddParticipant = (user) => {
    if (!participants.some((p) => p._id === user._id)) {
      setParticipants((prev) => [...prev, user]);
      setIsSearchOpen(false);
      setNewParticipant("");
    }
  };

  const handleRemoveParticipant = (id) => {
    setParticipants((prev) => prev.filter((p) => p._id !== id));
  };

  const handleSearch = async () => {
    try {
      setIsLoading(true);
      const { data } = await axios.get(
        `${host}/api/auth/getUsers`
      );
      const filteredResults = data.filter(
        (user) =>
          user._id !== userDetails._id &&
          user.username.toLowerCase().includes(newParticipant.toLowerCase())
      );
      setSearchResults(filteredResults);
      setIsSearchOpen(true);
    } catch (error) {
      console.error("Error fetching users:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      setImage(file);
    }
  };

  return (
    <ModalShell
      open={Boolean(OpenChannelDetails)}
      onClose={closeChannelDetails}
      title="Create a Channel"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={closeChannelDetails}
            className="bg-rq-elevated text-rq-text border border-rq-line rounded-lg px-4 py-2 text-sm font-medium hover:bg-rq-hover transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="create-channel-form"
            disabled={isLoading}
            className="inline-flex items-center gap-2 bg-rq-accent text-white rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50 transition"
          >
            {isLoading ? <Spinner size={16} /> : "Create Channel"}
          </button>
        </div>
      }
    >
      <form id="create-channel-form" onSubmit={handleCreateChannel} className="space-y-4">
        <div>
          <label className="block text-sm text-rq-muted mb-1">Channel Name</label>
          <input
            type="text"
            value={channelName}
            onChange={(e) => setChannelName(e.target.value)}
            required
            placeholder="e.g. engineering"
            className="h-10 w-full rounded-lg bg-rq-elevated border border-rq-line px-3 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-sm text-rq-muted mb-1">Description</label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What is this channel about?"
            className="w-full rounded-lg bg-rq-elevated border border-rq-line p-3 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 bg-rq-elevated text-rq-text border border-rq-line rounded-lg px-3 py-2 text-xs font-medium cursor-pointer hover:bg-rq-hover transition">
            <Camera size={15} />
            <span>Upload Image</span>
            <input
              type="file"
              className="hidden"
              accept="image/*"
              onChange={handleImageUpload}
            />
          </label>
          {image && <span className="text-xs text-rq-muted truncate">{image.name}</span>}
        </div>

        <div>
          <label className="block text-sm text-rq-muted mb-1.5">Privacy</label>
          <div className="flex items-center gap-3">
            <label
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer transition ${
                privacy === "public"
                  ? "bg-rq-accent-soft border-rq-accent text-rq-accent"
                  : "bg-rq-elevated border-rq-line text-rq-muted hover:text-rq-text"
              }`}
            >
              <input
                type="radio"
                name="privacy"
                value="public"
                checked={privacy === "public"}
                onChange={(e) => setPrivacy(e.target.value)}
                className="hidden"
              />
              <Globe size={14} />
              <span>Public</span>
            </label>
            <label
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer transition ${
                privacy === "private"
                  ? "bg-rq-accent-soft border-rq-accent text-rq-accent"
                  : "bg-rq-elevated border-rq-line text-rq-muted hover:text-rq-text"
              }`}
            >
              <input
                type="radio"
                name="privacy"
                value="private"
                checked={privacy === "private"}
                onChange={(e) => setPrivacy(e.target.value)}
                className="hidden"
              />
              <Lock size={14} />
              <span>Private</span>
            </label>
          </div>
        </div>

        {privacy === "private" && (
          <div className="space-y-2 relative">
            <label className="block text-sm text-rq-muted mb-1">Add Participants</label>
            {participants.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {participants.map((participant) => (
                  <span
                    key={participant._id}
                    className="inline-flex items-center gap-1.5 bg-rq-accent-soft text-rq-accent rounded-full px-2.5 py-1 text-xs font-medium"
                  >
                    <span>{participant.username}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveParticipant(participant._id)}
                      aria-label={`Remove ${participant.username}`}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <input
              type="text"
              placeholder="Search participants..."
              value={newParticipant}
              onChange={(e) => setNewParticipant(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleSearch())}
              onFocus={handleSearch}
              className="h-10 w-full rounded-lg bg-rq-elevated border border-rq-line px-3 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
            />
            {isSearchOpen && (
              <div className="mt-1 max-h-48 overflow-y-auto rq-scroll rounded-xl border border-rq-line bg-rq-elevated p-1.5 shadow-lg">
                {isLoading ? (
                  <div className="flex justify-center py-4">
                    <Spinner />
                  </div>
                ) : searchResults.length > 0 ? (
                  searchResults.map((user) => {
                    const isSelected = participants.some((p) => p._id === user._id);
                    return (
                      <div
                        key={user._id}
                        onClick={() => handleAddParticipant(user)}
                        className={`flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer transition ${
                          isSelected
                            ? "bg-rq-accent-soft text-rq-text"
                            : "hover:bg-rq-hover text-rq-text"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar src={user.profilePicture} name={user.username} size={28} />
                          <div className="min-w-0">
                            <p className="text-sm truncate">{user.username}</p>
                            <p className="text-xs text-rq-muted truncate">{user.email}</p>
                          </div>
                        </div>
                        {isSelected && <Check size={15} className="text-rq-accent shrink-0" />}
                      </div>
                    );
                  })
                ) : (
                  <EmptyState icon={Users} title="No Users Found" />
                )}
              </div>
            )}
          </div>
        )}
      </form>
    </ModalShell>
  );
};

export default CreateChannel;
