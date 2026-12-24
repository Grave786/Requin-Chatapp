import React, { useEffect, useState } from "react";
import { Camera, Plus, Trash2 } from "lucide-react";
import axios from "axios";
import { message } from "antd";
import { useNavigate } from "react-router-dom";
import {
  allUsersRoute,
  host,
  leaveGroupRoute,
  removeParticipant,
  updateGroupRoute,
} from "../utilis/APIRoutes";
import { ModalShell, Avatar, IconButton, ConfirmDialog } from "./ui";
import { isResolvableProfile, openUserProfile } from "../api/chatUsers";

const GroupDetails = ({
  openGroupDetails,
  userDetails,
  closeGroupDetails,
  currentChat,
  currentUser,
  onChatUpdate,
}) => {
  const [hasExited, setHasExited] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [isEditingGroup, setIsEditingGroup] = useState(false);
  const [profilePic, setProfilePic] = useState(null);
  const [updatedMembers, setUpdatedMembers] = useState(currentChat.users);
  const [userList, setUserList] = useState([]); // Store all users you can add
  const [showUserList, setShowUserList] = useState(false); // Control visibility of the user list
  const [pendingAction, setPendingAction] = useState(null);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    setHasExited(
      currentChat?.users?.some(
        (user) =>
          user.userId.username === userDetails.username &&
          user.status === "left"
      )
    );
    setUpdatedMembers(
      currentChat?.users?.filter((user) => user.status !== "left") || []
    );
  }, [currentChat, userDetails.username]);

  useEffect(() => {
    if (openGroupDetails && currentChat) {
      setNewGroupName(currentChat.chatName);
      setProfilePic(currentChat.profilePic);
      axios.get(`${allUsersRoute}/${currentUser}`).then((response) => {
        setUserList(response.data.users);
      });
    }
  }, [openGroupDetails, currentChat, currentUser]);

  const handleToggleUserList = () => {
    setShowUserList((prev) => !prev); // Toggle the user list visibility
  };

  const handleExitGroup = async () => {
    try {
      const response = await axios.put(
        `${host}/api/chat/exitGroup`,
        {
          chatId: currentChat?._id,
          userId: currentUser,
        }
      );
      if (response.data.success) {
        const remainingMembers = updatedMembers.filter(
          (member) => member?.userId?._id !== currentUser
        );
        setUpdatedMembers(remainingMembers);
        if (currentUser === currentChat?.groupAdmin?._id) {
          const newAdmin = currentChat?.users
            .filter((member) => member.status !== "left")
            .sort((a, b) =>
              a.userId?.username.localeCompare(b.userId?.username)
            )[0]?.userId;
          if (newAdmin) {
            message.success(
              `You have exited the group. ${newAdmin.username} is the new admin.`
            );
            currentChat.groupAdmin = newAdmin;
          } else {
            message.warning("No other members available to assign as admin.");
          }
        } else {
          message.success("You have exited the group.");
        }

        setHasExited(true);
      } else {
        message.error("Failed to exit the group.");
      }
    } catch (error) {
      message.error("An error occurred while trying to exit the group.");
    }
  };

  const handleLeaveGroup = async () => {
    try {
      const response = await axios.put(leaveGroupRoute, {
        chatId: currentChat?._id,
        userId: currentUser,
      });

      if (response.data.success) {
        message.success("You have left the group!");
        navigate("/");
      } else {
        message.error("Failed to leave the group.");
      }
    } catch (error) {
      message.error("Server error. Unable to leave the group.");
    }
  };

  const handleRemoveParticipant = async (participantId) => {
    try {
      setUpdatedMembers((prevMembers) =>
        prevMembers.filter((member) => member?.userId?._id !== participantId)
      );

      const response = await axios.post(
        `${host}/api/chat/removeParticipant`,
        {
          chatId: currentChat?._id,
          userId: currentUser,
          participantId,
        }
      );
      if (response.data.success) {
        message.success("You have removed the participant from the group!");
      } else {
        message.error("Failed to removed the participant from the group.");
      }
    } catch (error) {
      message.error("Server error. Unable to leave the group.");
    }
  };

  const handleConfirmAction = async () => {
    if (!pendingAction) return;
    setConfirmLoading(true);
    try {
      if (pendingAction.type === "exit") {
        await handleExitGroup();
      } else if (pendingAction.type === "delete") {
        await handleLeaveGroup();
      } else if (pendingAction.type === "remove" && pendingAction.memberId) {
        await handleRemoveParticipant(pendingAction.memberId);
      }
      setPendingAction(null);
    } finally {
      setConfirmLoading(false);
    }
  };
  const handleEditGroup = () => {
    setIsEditingGroup(true);
  };

  const handleSaveGroupName = async () => {
    try {
      const response = await axios.put(
        `${updateGroupRoute}/${currentChat._id}`,
        {
          chatName: newGroupName,
        }
      );

      if (response.data.success) {
        message.success("Group name updated!");
        setIsEditingGroup(false);
        if (onChatUpdate) {
          onChatUpdate(response.data.chat);
        }
      } else {
        message.error("Failed to update group name.");
      }
    } catch (error) {
      message.error("Failed to update group name.");
    }
  };

  const handleCancelEdit = () => {
    setIsEditingGroup(false);
    setNewGroupName(currentChat.chatName);
  };

  const handleProfilePictureChange = async (event) => {
    const file = event.target.files[0];

    if (!file) {
      message.error("No file selected");
      return;
    }
    const formData = new FormData();
    formData.append("profilePic", file);
    formData.append("chatName", newGroupName);
    try {
      const response = await axios.put(
        `${updateGroupRoute}/${currentChat._id}`,
        formData,
        { headers: { "Content-Type": "multipart/form-data" } }
      );
console.log("response for profile pic",response);

      if (response.data.success) {
        message.success("Profile picture updated successfully");

        const updatedChat = response.data.chat;

        setProfilePic(updatedChat.profilePic);
        if (onChatUpdate) {
          onChatUpdate(updatedChat); // Propagate changes to parent
        }
      } else {
        message.error("Failed to update profile picture");
      }
    } catch (error) {
      message.error("Error updating profile picture");
    }
  };

  const handleAddUserToGroup = async (userIdToAdd) => {
    try {
      // Check if the user is an admin
      if (currentUser !== currentChat.groupAdmin._id) {
        message.error("You must be an admin to add members.");
        return;
      }

      const response = await axios.put(
        `${host}/api/chat/addMemberToGroup`, // API endpoint
        {
          chatId: currentChat._id,
          userIdToAdd,
          adminId: currentUser,
        }
      );
      console.log("response for add member", response);

      if (response.data.success) {
        // Assuming `response.data.user` contains the user info including username
     const newMember = response.data.data.users.find(
       (user) => user.userId._id === userIdToAdd
     );
console.log("newMember", newMember);

        message.success("Member added successfully!");
        setUpdatedMembers((prevMembers) => [
          ...prevMembers,
          {
            userId: newMember,
          },
        ]);
      } else {
        message.error(response.data.message || "Failed to add member.");
      }
    } catch (error) {
      message.error("Error adding member to group.");
    }
  };

  return (
    <ModalShell
      open={Boolean(openGroupDetails)}
      onClose={closeGroupDetails}
      title="Group Details"
    >
      <div className="flex flex-col items-center text-center pb-5 border-b border-rq-line">
        <div className="relative">
          <Avatar
            src={profilePic}
            name={currentChat?.chatName || "Group"}
            size={80}
          />
          <label
            htmlFor="photos"
            className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full bg-rq-accent text-white shadow cursor-pointer hover:opacity-90 transition"
            title="Change group photo"
          >
            <Camera size={14} />
          </label>
          <input
            type="file"
            name="profilePicture"
            accept=".jpg, .jpeg, .png"
            id="photos"
            className="hidden"
            onChange={handleProfilePictureChange}
          />
        </div>

        <div className="mt-4 w-full">
          {isEditingGroup ? (
            <div className="space-y-3">
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                className="h-10 w-full rounded-lg bg-rq-elevated border border-rq-line px-3 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
                placeholder="Enter new group name"
              />
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="bg-rq-elevated text-rq-text border border-rq-line rounded-lg px-4 py-2 text-xs font-medium hover:bg-rq-hover transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveGroupName}
                  className="bg-rq-accent text-white rounded-lg px-4 py-2 text-xs font-medium hover:opacity-90 transition"
                >
                  Save
                </button>
              </div>
            </div>
          ) : (
            <div>
              <h2 className="text-lg font-semibold text-rq-text">
                {currentChat?.chatName || "Group Name"}
              </h2>
              <div className="mt-3 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={handleEditGroup}
                  className="bg-rq-elevated text-rq-text border border-rq-line rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-rq-hover transition"
                >
                  Edit Group
                </button>
                {hasExited ? (
                  <button
                    type="button"
                    onClick={() => setPendingAction({ type: "delete" })}
                    className="bg-rq-elevated border border-rq-line text-rq-danger rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-rq-hover transition"
                  >
                    Delete Group
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPendingAction({ type: "exit" })}
                    className="bg-rq-elevated border border-rq-line text-rq-danger rounded-lg px-3 py-1.5 text-xs font-medium hover:bg-rq-hover transition"
                  >
                    Exit Group
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-rq-muted">
            Group Members
          </h3>
          <IconButton
            icon={Plus}
            label="Add member"
            size={16}
            onClick={handleToggleUserList}
            className="p-1.5"
          />
        </div>

        {showUserList && (
          <div className="mb-3 rounded-xl border border-rq-line bg-rq-elevated p-2 max-h-48 overflow-y-auto rq-scroll space-y-1">
            {userList
              .filter(
                (user) =>
                  user &&
                  user?._id &&
                  !updatedMembers.some((member) => member.userId?._id === user._id)
              )
              .map((user) => (
                <div
                  key={user._id}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-rq-hover"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar src={user?.profilePicture} name={user.username} size={28} />
                    <span className="text-sm text-rq-text truncate">{user.username}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddUserToGroup(user?._id)}
                    className="bg-rq-accent text-white rounded-lg px-2.5 py-1 text-xs font-medium hover:opacity-90 transition"
                  >
                    Add
                  </button>
                </div>
              ))}
          </div>
        )}

        <div className="divide-y divide-rq-line rounded-xl border border-rq-line bg-rq-elevated">
          {currentChat &&
            updatedMembers
              .filter((member) => member.status !== "left")
              .map((member) => (
                <div
                  key={member.userId?._id}
                  className="flex items-center justify-between px-3 py-2.5"
                >
                  {isResolvableProfile(
                    member?.userId?._id,
                    member?.userId?.username
                  ) ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openUserProfile({
                          id: member.userId._id,
                          name: member.userId.username,
                          avatar: member.userId.profilePicture,
                        });
                      }}
                      aria-label={`View profile of ${member.userId.username}`}
                      className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent rounded-lg"
                    >
                      <Avatar
                        src={member?.userId?.profilePicture}
                        name={member?.userId?.username || ""}
                        size={30}
                      />
                      <span className="text-sm text-rq-text truncate hover:underline">
                        {member?.userId?.username}
                      </span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        src={member?.userId?.profilePicture}
                        name={member?.userId?.username || ""}
                        size={30}
                      />
                      <span className="text-sm text-rq-text truncate">
                        {member?.userId?.username}
                      </span>
                    </div>
                  )}
                  {member?.userId?._id === currentChat?.groupAdmin?._id ? (
                    <span className="bg-rq-accent-soft text-rq-accent text-[11px] font-medium px-2 py-0.5 rounded-full">
                      Group Admin
                    </span>
                  ) : (
                    currentChat?.groupAdmin?._id === userDetails?._id && (
                      <IconButton
                        icon={Trash2}
                        label="Remove member"
                        danger
                        size={15}
                        onClick={() =>
                          setPendingAction({
                            type: "remove",
                            memberId: member?.userId?._id,
                            memberName: member?.userId?.username || "this member",
                          })
                        }
                        className="p-1.5"
                      />
                    )
                  )}
                </div>
              ))}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={
          pendingAction?.type === "exit"
            ? "Leave this group?"
            : pendingAction?.type === "delete"
            ? "Delete this group?"
            : pendingAction?.type === "remove"
            ? `Remove ${pendingAction.memberName}?`
            : ""
        }
        message={
          pendingAction?.type === "exit"
            ? `You will stop receiving messages from ${currentChat?.chatName || "this group"}.`
            : pendingAction?.type === "delete"
            ? "This removes the group for everyone and cannot be undone."
            : pendingAction?.type === "remove"
            ? `${pendingAction.memberName} will be removed from this group.`
            : ""
        }
        confirmLabel={
          pendingAction?.type === "exit"
            ? "Leave"
            : pendingAction?.type === "delete"
            ? "Delete"
            : "Remove"
        }
        tone="danger"
        loading={confirmLoading}
        onConfirm={handleConfirmAction}
        onCancel={() => setPendingAction(null)}
      />
    </ModalShell>
  );
};

export default GroupDetails;