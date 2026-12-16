const Channel = require("../models/ChannelModel");
const {
  findHrmsUserById,
  findHrmsUsersByIds,
  hydrateDocsWithHrmsUsers,
  assertUsersInOrg,
} = require("../utils/hrmsIdentityResolver");

const addChannel = async (req, res) => {
  try {
    const { name, description, privacy, participants = [] } = req.body;
    const createdBy = String(req.identity?.subjectId || "");
    if (!createdBy || !name || !Array.isArray(participants)) {
      return res.status(400).json({
        success: false,
        message: "Channel name and participants are required",
      });
    }

    const userExists = await findHrmsUserById(createdBy);
    if (!userExists) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const isAdmin =
      req.identity?.role === "admin" ||
      req.identity?.globalRole === "super_admin" ||
      userExists.role === "admin";

    // Validate participants & organization boundary
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    const orgCheck = await assertUsersInOrg(
      participants,
      req.identity?.orgId || userExists.orgId || "",
      isGlobalSuper
    );
    const participantMap = orgCheck.userMap;

    if (participantMap.size !== participants.length) {
      return res.status(400).json({
        success: false,
        message: "One or more participant IDs are invalid",
      });
    }
    if (!orgCheck.ok) {
      return res.status(403).json({
        success: false,
        message: "Cross-organization channel participants are not allowed",
      });
    }

    // Set channel status based on conditions
    let status = "pending";
    let approvedBy = null;

 // If the user is an admin or creating a private channel, the channel will be approved
 if (isAdmin || privacy === "private") {
  status = "approved";
  approvedBy = createdBy;
} 
// If it's a public channel, the status should be "pending" for admin approval
if (privacy === 'public' && !isAdmin) {
  status = "pending"; // Keep status as pending if privacy is public and user is not admin
}
    // Format participants
    const formattedParticipants = participants.map((participantId) => ({
      user: participantId,
    }));

     // Add the creator to the participants list
     formattedParticipants.push({ user: createdBy });

    // Create channel
    const newChannel = new Channel({
      name,
      description,
      privacy: privacy || "private",
      createdBy,
      participants: formattedParticipants,
      status,
      isChannel: true,
      approvedBy,
    });

    await newChannel.save();

    // console.log("new channel",newChannel);
    
    const message =
      status === "approved"
        ? "Channel created successfully"
        : "Channel creation request sent for admin approval";

        console.log("new channel",newChannel);
        
    return res.status(201).json({
      success: true,
      message,
      data: newChannel,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};



const approveChannel = async (req, res) => {
  try {
    const { channelId } = req.params;
    const adminId = String(req.identity?.subjectId || "");
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    const adminUser = await findHrmsUserById(adminId);
    if (
      !adminUser ||
      (req.identity?.role !== "admin" && !isGlobalSuper && adminUser.role !== "admin")
    ) {
      return res.status(403).json({
        success: false,
        message: "Only admins can approve channels",
      });
    }

    const channel = await Channel.findById(channelId);
    if (!channel) {
      return res.status(404).json({
        success: false,
        message: "Channel not found",
      });
    }

    if (!isGlobalSuper && req.identity?.orgId && channel.createdBy) {
      const creator = await findHrmsUserById(channel.createdBy);
      if (creator?.orgId && String(creator.orgId) !== String(req.identity.orgId)) {
        return res.status(403).json({
          success: false,
          message: "Forbidden: Cross-organization channel approval denied",
        });
      }
    }

    if (channel.status === "approved") {
      return res.status(400).json({
        success: false,
        message: "Channel is already approved",
      });
    }

    if (channel.status === "rejected") {
      return res.status(400).json({
        success: false,
        message: "Channel has been rejected and cannot be approved",
      });
    }

    channel.status = "approved";
    channel.approvedBy = adminId;
    
    // Check if the admin is already in participants; if not, add them
    if (!channel.participants.some((participant) => participant.user.toString() === adminId)) {
      channel.participants.push({ user: adminId });
    }
    await channel.save();

    return res.status(200).json({
      success: true,
      message: "Channel has been successfully approved",
      data: channel,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

const getAllChannels = async (req, res) => {
  try {
    const userId = req.identity?.subjectId || req.query.userId;
    const role = req.identity
      ? req.identity.role === "admin" || req.identity.role === "super_admin"
        ? "admin"
        : "user"
      : req.query.role;
    let filter = {};

    if (role === "admin") {
      // Admins can see pending channels or channels approved by them
      filter = {
        $or: [
          { privacy: "private", status: "pending" },
          { approvedBy: userId },
          {
            privacy: "private",
            participants: { $elemMatch: { user: userId } },
          },
          {
            $and: [
              { privacy: "public" },
              { participants: { $elemMatch: { user: userId } } },
            ],
          },
        ],
        
      };
    } else if (role === "user") {
      // Users can see public channels or private channels they are part of
      filter = {
        $or: [
          { privacy: "public", status: "approved" },
          {
            $and: [
              { privacy: "private", status: "approved" },
              {
                $or: [
                  { createdBy: userId },
                  { participants: { $elemMatch: { user: userId } } },
                ],
              },
            ],
          },
        ],
      };
    }

     // Make sure the filter includes only channels that are marked as valid
    const rawChannels = await Channel.find(filter)
      .sort({ createdAt: -1 })
      .select(["name", "description", "status", "privacy", "createdBy", "participants", "approvedBy", "isChannel", "createdAt"])
      .lean();
    let channels = await hydrateDocsWithHrmsUsers(rawChannels, [
      "createdBy",
      "participants.user",
    ]);

    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    const orgId = req.identity?.orgId || "";
    if (!isGlobalSuper && orgId) {
      channels = channels.filter(
        (ch) => !ch.createdBy?.orgId || ch.createdBy.orgId === orgId
      );
    }
    
    return res.status(200).json({
      success: true,
      message: "Channels fetched successfully",
      data: channels,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "Server error." });
  }
};


const rejectChannel = async (req, res) => {
  try {
    const { channelId } = req.params;
    const adminId = String(req.identity?.subjectId || "");
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    const adminUser = await findHrmsUserById(adminId);

    if (
      !adminUser ||
      (req.identity?.role !== "admin" && !isGlobalSuper && adminUser.role !== "admin")
    ) {
      return res.status(403).json({ success: false, message: "Only admins can reject channels" });
    }

    const channels = await Channel.findById(channelId);
    if (!channels) {
      return res.status(404).json({ success: false, message: "Channel not found" });
    }

    if (!isGlobalSuper && req.identity?.orgId && channels.createdBy) {
      const creator = await findHrmsUserById(channels.createdBy);
      if (creator?.orgId && String(creator.orgId) !== String(req.identity.orgId)) {
        return res.status(403).json({
          success: false,
          message: "Forbidden: Cross-organization channel rejection denied",
        });
      }
    }

    if (channels.status === "rejected") {
      return res.status(400).json({ success: false, message: "Channel is already rejected" });
    }

    channels.status = "rejected";
    channels.approvedBy = adminId;
    await channels.save();

    return res.status(200).json({
      success: true,
      message: "Channel has been successfully rejected",
      data: channels,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};


const joinChannel = async(req,res)=>{
 try {
  const { channelId } = req.params;
  const userId = String(req.identity?.subjectId || "");
  const isGlobalSuper = req.identity?.globalRole === "super_admin";
  const channel = await Channel.findById(channelId)

  if(!channel ){
    return res.status(404).json({
      success: false,
      message: "Channel not found",
    });
  }

  if (!isGlobalSuper && req.identity?.orgId && channel.createdBy) {
    const creator = await findHrmsUserById(channel.createdBy);
    if (creator?.orgId && String(creator.orgId) !== String(req.identity.orgId)) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: Cross-organization channel access denied",
      });
    }
  }

  //Check if the channel is public and approved
  if(channel.privacy !== "public" || channel.status !== "approved"){
    return res.status(400).json({
      success: false,
      message: "Channel is not public or not approved yet",
    });
  }
  
  //Check if the user is already  a participant in the channel
  if(channel.participants.some(participant => participant.user.toString() === userId)){
    return res.status(400).json({
      success: false,
      message: "User is already a participant in the channel",
    });
  } 
  channel.participants.push({ user: userId })
  await channel.save()

  console.log("channel from join",channel);
  
  return res.status(200).json({
    success: true,
    message: "Channel joined successfully",
    data: channel
  })
 } catch (error) {
  console.error(error);
  res.status(500).json({ success: false, message: "Server error" });
 }
}


module.exports={addChannel,approveChannel,getAllChannels,rejectChannel,joinChannel}