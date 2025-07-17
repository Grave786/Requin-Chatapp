import React, { useState, useEffect } from "react";
import AccountTreeRoundedIcon from "@mui/icons-material/AccountTreeRounded";
import TagRoundedIcon from "@mui/icons-material/TagRounded";
import axios from "axios";
import { IoMdNotifications } from "react-icons/io";
import CreateChannel from "./AddChannel";

const Channels = ({ channels, showChat, showChannel, setShowChat, setShowChannel, userDetails, changeChannel, socket, handleShowChannel }) => {
  const [channelChats, setChannelChats] = useState([]);
  const [joinChannels, setJoinChannels] = useState(new Set())
  const [currentSelectedChannel, setCurrentSelectedChannel] = useState(null);
  const [OpenChannelDetails, setOpenChannelDetails] = useState(false);
  const [notificationData, setNotificationData] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleChangeChannel = (index, channel) => {
    setCurrentSelectedChannel(index);
    changeChannel(channel);
  };
  const fetchChannels = async () => {
    setIsLoading(true);
    try {
      const response = await axios.get(
        "http://localhost:5000/api/channel/getChannels",
        {
          params: {
            userId: userDetails._id,
            role: userDetails.role,
          },
        }
      );
      console.log("response for channels", response);

      if (response.data.success) {
        // Filter out rejected channels
        const filteredChannels = response.data.data.filter(
          (channel) => channel.status !== "rejected"
        );
        setChannelChats(filteredChannels);

        //Update joinChannels
        const joinedChannels = new Set(
          filteredChannels
            .filter((channel) => channel.participants.some((participant) => participant.user.toString() === userDetails._id) && channel.status === "approved")
            .map((channel) => channel._id)
        );

        setJoinChannels(joinedChannels);
        console.log("Joined channels:", joinChannels);
      } else {
        console.error("Failed to fetch channels:", response.data.message);
      }
    } catch (error) {
      console.error("Error fetching channels:", error);
      setChannelChats([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const interval = setInterval(() => {
      if (userDetails?._id && userDetails?.role) {
        fetchChannels();
      }
    }, 100);

    return () => clearInterval(interval);
  }, [userDetails?._id, userDetails?.role]);

  // Handle channel approval
  const handleApproval = async (channelId) => {
    try {
      const response = await axios.put(
        `http://localhost:5000/api/channel/approve-channel/${channelId}/${userDetails._id}`
      );
      if (response.data.success) {
        socket.current.emit("channel-approve", {
          channelId,
          channelName: notificationData.channelName,
          createdBy: notificationData.createdBy,
          privacy: notificationData.privacy,
          creatorRole: notificationData.creatorRole,
        });

        setNotificationData(null);
        fetchChannels();
      } else {
        console.error("Approval failed: ", response.data.message);
      }
    } catch (error) {
      console.error("Error approving channel:", error);
    }
  };
  // Handle channel rejection
  const handleRejection = async (channelId) => {
    try {
      const response = await axios.put(
        `http://localhost:5000/api/channel/reject-channel/${channelId}/${userDetails._id}`
      );

      if (response.data.success) {
        // Emit socket event to notify creator
        socket.current.emit("channel-reject", {
          channelId,
          channelName: notificationData.channelName,
          createdBy: notificationData.createdBy,
          privacy: notificationData.privacy,
          creatorRole: notificationData.creatorRole,
        });

        setNotificationData(null);
        fetchChannels();
      } else {
        console.error("Reject failed: ", response.data.message);
      }
    } catch (error) {
      console.error("Error rejecting channel:", error);
    }
  };

  // Listen for socket events
  useEffect(() => {
    if (socket.current) {
      socket.current.on("notify-admin", (data) => {
        console.log("Notification data received:", data);

        const { channelId, channelName, createdBy, message, creatorRole } =
          data;

        // Show the modal only if the current user is an admin
        if (userDetails?.role === "admin") {
          setNotificationData({
            channelId,
            channelName,
            createdBy,
            message: message || "Please review the request.",
            creatorRole,
          });
        } else {
          console.log("Notification not relevant to non-admin users.");
        }
      });

      socket.current.on("channel-approved", (data) => {
        console.log("Channel Approved:", data);

        if (data.createdBy === userDetails?.username) {
          alert(
            `Your channel "${data.channelName}" has been approved by the admin.`
          );
        }

        fetchChannels();
      });

      socket.current.on("channel-rejected", (data) => {
        if (data.createdBy === userDetails?.username) {
          alert(
            `Your channel "${data.channelName}" has been rejected by the admin.`
          );
        }
        fetchChannels();
      });
      // Cleanup listeners on unmount
      return () => {
        socket.current.off("notify-admin");
        socket.current.off("channel-approved");
        socket.current.off("channel-rejected");
      };
    }
  }, [socket, userDetails?.username]);

  const handleJoinChannel = async (channelId) => {
    try {
      const response = await axios.post(
        `http://localhost:5000/api/channel/join-channel/${channelId}/${userDetails._id}`
      );
      console.log("response for join", response);

      if (response.data.success) {
        alert("Channel joined successfully!");
        alert(response.data.message);
        setJoinChannels((prev) => new Set([...prev, channelId])); // Update the state
        console.log("Joined channels:", joinChannels);
      } else {
        console.error("Join failed: ", response.data.message);
      }
    } catch (error) {
      console.error("Error joining channel:", error);
    }
  }
  return (
    <>
      <div
        className={`lg:relative absolute md:ml-[3rem] ml-14 inset-0 bg-card geist bg-[#202731] text-foreground text-gray-800 h-screen w-auto z-20 md:w-auto transition-transform transform pt-[4.3rem] overflow-y-auto hide-scrollbar ${showChannel && !showChat ? "translate-x-0" : "-translate-x-full"
          } lg:translate-x-0 flex flex-col shadow-lg`}
      >
        <div className="mb-6">
          <div className="flex items-center justify-between px-6 py-3 bg-[#202731] text-white">
            <h2 className="text-sm font-bold flex items-center gap-1 px-3 py-3 bg-[#202731] cursor-pointer text-white hover:bg-[#2f3947]">
              Channels
            </h2>
            <button
              onClick={() => setOpenChannelDetails(true)}
              className="text-white bg-accent rounded-full w-6 h-6 flex items-center justify-center hover:bg-opacity-80"
              title="Add new channel"
            >
              +
            </button>
          </div>
          <div className="flex items-center gap-1 px-9 py-0 pb-3 bg-[#202731] text-gray-400 text-sm font-semibold">
            <AccountTreeRoundedIcon fontSize="small" />
            <span>Organization</span>
          </div>
          <ul className="space-y-1 px-5 py-2">
            {channelChats?.map((channel, index) => (
              <li
                key={channel._id}
                className={`flex items-center gap-3 px-3 py-1 text-white rounded-md transition-all cursor-pointer ${index === currentSelectedChannel
                  ? "bg-accent"
                  : "bg-[#202731] hover:bg-[#2f3947]"
                  }`}
                onClick={() => {
                  setCurrentSelectedChannel(index);
                  handleChangeChannel(index, channel);
                  handleShowChannel();
                }}
              >
                <TagRoundedIcon className="text-gray-400" />
                {/* Channel Details */}
                <div className="flex-1">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-medium">{channel.name}</span>
                    {/* {channel.privacy === "public" &&
                      !channel.joined &&
                      channel.createdBy.username !== userDetails.username &&
                      userDetails.role !== "admin" &&
                      channel.privacy !== "private" &&
                      channel.status === "approved" && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation(); // Prevent parent click
                            handleJoinChannel(channel._id);
                          }}
                          className="text-sm px-3 py-1 bg-blue-500 text-white rounded-md hover:bg-blue-600"
                        >
                          Join
                        </button>
                      )}
                    {joinChannels.has(channel._id) && (
                      <button
                        className="text-sm px-3 py-1 bg-gray-600 text-white rounded-md"
                      >
                        Joined
                      </button>
                    )} */}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {OpenChannelDetails && (
        <CreateChannel
          OpenChannelDetails={OpenChannelDetails}
          closeChannelDetails={() => setOpenChannelDetails(false)}
          userDetails={userDetails}
          onChannelCreated={fetchChannels}
          socket={socket}
        />
      )}

      {/* Notification Modal */}
      {notificationData && (
        <div
          className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50 z-50"
          onClick={() => setNotificationData(null)}
        >
          <div
            className="bg-white p-6 sm:p-8 rounded-xl shadow-lg w-full max-w-md sm:max-w-lg relative transform transition-all scale-100"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Section */}
            <div className="flex items-center space-x-4 mb-6">
              <IoMdNotifications size={40} className="text-blue-600" />
              <h3 className="text-xl sm:text-2xl font-semibold text-gray-800">
                New Channel Notification
              </h3>
            </div>

            {/* Content Section */}
            <div className="text-gray-700 space-y-4">
              <p className="text-base">
                A new channel <strong>"{notificationData.channelName}"</strong>{" "}
                was created by <strong>{notificationData.createdBy}</strong>.
              </p>
              <p className="text-sm text-gray-500">
                {notificationData.message || "Please review the request."}
              </p>
            </div>

            {/* Divider */}
            <div className="my-6 border-t border-gray-200"></div>

            {/* Action Buttons */}
            <div className="flex justify-between">
              <button
                onClick={() => handleRejection(notificationData.channelId)}
                className="w-full sm:w-auto px-6 py-2 rounded-full border border-red-500 text-red-500 font-medium hover:bg-red-500 hover:text-white transition duration-200 ease-in-out mr-2"
              >
                Reject
              </button>
              <button
                onClick={() => handleApproval(notificationData.channelId)}
                className="w-full sm:w-auto px-6 py-2 rounded-full bg-green-500 text-white font-medium hover:bg-green-600 transition duration-200 ease-in-out ml-2"
              >
                Approve
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Channels;
