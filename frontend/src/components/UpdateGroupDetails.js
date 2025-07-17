import React, { useEffect, useState } from "react";
import { RxCross2 } from "react-icons/rx";
import { CgProfile } from "react-icons/cg";
import axios from "axios";
import { message } from "antd";
import { useNavigate } from "react-router-dom";
import {
  allUsersRoute,
  leaveGroupRoute,
  removeParticipant,
  updateGroupRoute,
} from "../utilis/APIRoutes";
import { MdOutlinePhotoCamera } from "react-icons/md";
import { FaTrash, FaPlus } from "react-icons/fa6";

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
    if (window.confirm("Are you sure you want to exit the group?")) {
      try {
        const response = await axios.put(
          "http://localhost:5000/api/chat/exitGroup",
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

          //closeGroupDetails();
        } else {
          message.error("Failed to exit the group.");
        }
      } catch (error) {
        //console.log("Error exiting group:", error);
        message.error("An error occurred while trying to exit the group.");
      }
    }
  };

  const handleLeaveGroup = async () => {
    if (window.confirm("Are you sure you want to leave the group?")) {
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
    }
  };

  const handleRemoveParticipant = async (participantId) => {
    try {
      setUpdatedMembers((prevMembers) =>
        prevMembers.filter((member) => member?.userId?._id !== participantId)
      );

      const response = await axios.post(
        "http://localhost:5000/api/chat/removeParticipant",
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
        "http://localhost:5000/api/chat/addMemberToGroup", // API endpoint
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
    <>
      {/* Overlay */}
      <div
        className={`fixed inset-0 bg-black opacity-50 z-40 ${
          openGroupDetails ? "block" : "hidden"
        }`}
        onClick={closeGroupDetails}
      ></div>

      {/* Sliding Group Details Panel */}
      <div
        className={`fixed top-0 right-0 h-full bg-white z-[1000] md:w-[30%] xs:w-full transform transition-transform duration-700 ease-in-out xs:overflow-y-scroll ${
          openGroupDetails ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex flex-col items-center p-6 text-center">
          {/* Header Section */}
          <div className="w-full h-40 bg-gradient-to-r from-[#39ADEB] to-[#1696DB] relative">
            <RxCross2
              size={"2rem"}
              className="absolute top-4 right-4 cursor-pointer hover:text-gray-300 transition-all"
              onClick={closeGroupDetails}
            />
            <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2">
              <div className="flex items-center justify-center relative w-38 h-38 rounded-full overflow-hidden border-4 border-white p-0">
                {/* Profile Icon or Group's Picture */}
                {profilePic ? (
                  <img
                    src={profilePic}
                    alt="Group Profile"
                    className="w-32 h-32 rounded-full mx-auto object-cover border-4 border-green-500"
                  />
                ) : (
                  <CgProfile className="w-32 h-32 text-gray-500 mx-auto" />
                )}

                {/* Camera Icon Positioned Below */}
                <div className="flex justify-center items-center w-32 h-32 bottom-0 bg-slate-700 hover:bg-gray-900 absolute z-10 rounded-full opacity-50 p-0 ml-1 translate-y-14 cursor-pointer">
                  <label htmlFor="photos">
                    <MdOutlinePhotoCamera
                      size="2.5rem"
                      className="z-20 text-white mb-8"
                    />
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
              </div>
            </div>
          </div>

          {/* Group Name Section */}
          <div className="mt-8 w-full">
            {isEditingGroup ? (
              <div className="flex flex-col items-center">
                <input
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  className="w-full p-2 rounded-md text-black mb-4"
                  placeholder="Enter new group name"
                />
                <div className="flex justify-center gap-4">
                  <button
                    onClick={handleSaveGroupName}
                    className="bg-green-600 text-white px-4 py-2 rounded-2xl"
                  >
                    Save
                  </button>
                  <button
                    onClick={handleCancelEdit}
                    className="bg-red-600 text-white px-4 py-2 rounded-2xl"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center">
                <h2 className="text-2xl font-medium">
                  {currentChat?.chatName || "Group Name"}
                </h2>
                <div className="mt-6">
                  <button
                    onClick={handleEditGroup}
                    className="bg-green-600 text-white px-4 py-2 rounded-2xl m-2 hover:bg-green-700 transition-colors duration-300 ease-in-out"
                  >
                    Edit Group
                  </button>
                  {hasExited ? (
                    <button
                      onClick={handleLeaveGroup}
                      className="bg-red-600 text-white px-4 py-2 rounded-lg m-2 hover:bg-red-700 transition-colors duration-300 ease-in-out"
                    >
                      Delete Group
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        handleExitGroup();
                      }}
                      className="bg-yellow-600 text-white px-4 py-2 rounded-lg m-2 hover:bg-yellow-700 transition-colors duration-300 ease-in-out"
                    >
                      Exit Group
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Group Members Section */}
          <div className="mt-8 w-full px-4">
            <h3 className="text-xl font-medium border-b border-gray-300 text-green-500 text-left flex items-center justify-between">
              <span>Group Members</span>
              <FaPlus
                onClick={handleToggleUserList} // Replace with your method to add members
                className="cursor-pointer text-green-500 w-6 h-6"
              />
            </h3>
            {/* User List */}
            {showUserList && (
              <div className="mt-4 bg-white shadow-lg rounded-lg p-4 max-h-96 overflow-auto">
                {userList.filter(user => user && user?._id && !updatedMembers.some(member => member.userId?._id === user._id)).map((user) => (
                    <div
                      key={user._id}
                      className="flex justify-between items-center py-2 px-4 border-b border-gray-200"
                    >
                      <div className="flex items-center gap-3">
                        {user?.profilePicture ? (
                          <img
                            src={user?.profilePicture}
                            alt="User Profile"
                            className="w-10 h-10 rounded-full object-cover"
                          />
                        ) : (
                          <CgProfile className="w-10 h-10 text-gray-500" />
                        )}
                        <span className="text-black">{user.username}</span>
                      </div>
                      <button
                        onClick={() => handleAddUserToGroup(user?._id)}
                        className="bg-green-600 text-white py-1 px-3 rounded-lg hover:bg-green-700"
                      >
                        Add
                      </button>
                    </div>
                  ))}
              </div>
            )}
            <div className="mt-4">
              {currentChat &&
                updatedMembers
                  .filter((member) => member.status !== "left")
                  .map((member) => (
                    <div
                      key={member.userId?._id}
                      className="text-white mt-2 flex items-center border-b border-gray-300 rounded-md p-2 justify-between"
                    >
                      <div className="flex items-center gap-3">
                        {member?.userId?.profilePicture ? (
                          <img
                            src={member?.userId?.profilePicture}
                            alt="User Profile"
                            className="w-10 h-10 rounded-full object-cover"
                          />
                        ) : (
                          <CgProfile className="text-white w-10 h-10" />
                        )}
                        <span className="text-black">
                          {member?.userId?.username}
                        </span>
                      </div>
                      {member?.userId?._id !== currentChat?.groupAdmin?._id && (
                        <FaTrash
                          onClick={() => {
                            handleRemoveParticipant(member?.userId?._id);
                          }}
                          className={`w-4 h-4 cursor-pointer text-red-500 ${
                            currentChat?.groupAdmin?._id === userDetails?._id
                              ? "block"
                              : "hidden"
                          }`}
                        />
                      )}
                      {member?.userId?._id === currentChat?.groupAdmin?._id && (
                        <span className="ml-2 text-sm text-green-500 bg-green-100 px-2 py-0.5 rounded-full">
                          Group Admin
                        </span>
                      )}
                    </div>
                  ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default GroupDetails;