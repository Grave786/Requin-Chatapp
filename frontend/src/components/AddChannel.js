import React, { useState } from "react";
import {Box,Button,TextField,Typography,FormControl,FormLabel, RadioGroup,FormControlLabel,Radio,IconButton,Chip,List, CircularProgress,ListItem,ListItemAvatar,Avatar,ListItemText} from "@mui/material";
import PublicIcon from "@mui/icons-material/Public";
import LockIcon from "@mui/icons-material/Lock";
import PhotoCamera from "@mui/icons-material/PhotoCamera";
import CloseIcon from "@mui/icons-material/Close";
import axios from "axios";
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
        `http://localhost:5000/api/channel/add-channel/${userDetails._id}`,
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
        "http://localhost:5000/api/auth/getUsers"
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
    <Box
      sx={{
        position: "absolute",
        top: 60,
        right: 0,
        width: {
          xs: "100%",
          sm: "300px",
          md: "400px",
        },
        height: "100vh",
        boxShadow: "0px 4px 10px rgba(0,0,0,0.1)",
        borderRadius: {
          xs: "0",
          sm: "8px 0 0 8px",
        },
        backgroundColor: "#fff",
        zIndex: 1000,
        padding: "1rem",
        overflowY: "auto",
      }}
    >
      <IconButton
        onClick={closeChannelDetails}
        sx={{
          position: "absolute",
          top: 10,
          right: 10,
          color: "#000",
        }}
      >
        <CloseIcon />
      </IconButton>
      <Typography variant="h5" align="center" sx={{ marginBottom: "1rem" }}>
        Create a Channel
      </Typography>
      <form onSubmit={handleCreateChannel}>
        <TextField
          fullWidth
          label="Channel Name"
          variant="outlined"
          value={channelName}
          onChange={(e)=>setChannelName(e.target.value)}
          required
          sx={{ marginBottom: "1rem" }}
        />
        <TextField
          fullWidth
          label="Description"
          variant="outlined"
          multiline
          rows={3}
          value={description}
          onChange={(e)=>setDescription(e.target.value)}
          sx={{ marginBottom: "1rem" }}
        />

        {/* Image Upload */}
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: "1rem",
            marginBottom: "1rem",
          }}
        >
          <Button
            variant="outlined"
            component="label"
            sx={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
            }}
          >
            <PhotoCamera />
            Upload Image
            <input
              type="file"
              hidden
              accept="image/*"
              onChange={handleImageUpload}
            />
          </Button>
          {image && <Typography>{image.name}</Typography>}
        </Box>

        {/* Privacy Options */}
        <FormControl component="fieldset" sx={{ marginBottom: "1rem" }}>
          <FormLabel component="legend">Privacy</FormLabel>
          <RadioGroup row value={privacy} onChange={(e)=>setPrivacy(e.target.value)}>
            <FormControlLabel
              value="public"
              control={<Radio />}
              label={
                <Box
                  sx={{ display: "flex", alignItems: "center", gap: "0.5rem" }}
                >
                  <PublicIcon /> Public
                </Box>
              }
            />
            <FormControlLabel
              value="private"
              control={<Radio />}
              label={
                <Box
                  sx={{ display: "flex", alignItems: "center", gap: "0.5rem" }}
                >
                  <LockIcon /> Private
                </Box>
              }
            />
          </RadioGroup>
        </FormControl>

        {/* Add Participants - Only visible when Privacy is Private */}
{privacy === "private" && (
  <Box sx={{ marginBottom: "1rem" }}>
    <Box
      sx={{
        display: "flex",
        flexWrap: "wrap",
        gap: "0.5rem",
        alignItems: "center",
      }}
    >
      {participants.map((participant) => (
        <Chip
          key={participant._id}
          label={participant.username}
          onDelete={() => handleRemoveParticipant(participant._id)}
          color="primary"
        />
      ))}
      <TextField
        fullWidth
        label="Add Participant"
        variant="outlined"
        value={newParticipant}
        onChange={(e) => setNewParticipant(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && handleSearch()}
        onFocus={handleSearch}
        sx={{ flex: 1, minWidth: "200px" }}
      />
    </Box>
    {isSearchOpen && (
      <List
        sx={{
          position: "absolute",
          backgroundColor: "white",
          maxHeight: "400px",
          overflowY: "auto",
          width: "100%",
          zIndex: 10,
          mt: 1,
        }}
      >
        {isLoading ? (
          <Box sx={{ display: "flex", justifyContent: "center", padding: "1rem" }}>
            <CircularProgress size={24} />
          </Box>
        ) : searchResults.length > 0 ? (
          searchResults.map((user) => (
            <ListItem key={user._id} button onClick={() => handleAddParticipant(user)}>
              <ListItemAvatar>
                <Avatar src={user.profilePicture || "/default-avatar.png"} />
              </ListItemAvatar>
              <ListItemText primary={user.username} secondary={user.email} />
            </ListItem>
          ))
        ) : (
          <Box sx={{ padding: "1rem", textAlign: "center" }}>No Users Found</Box>
        )}
      </List>
    )}
  </Box>
)}

        {/* Submit Button */}
        <Button
          type="submit"
          variant="contained"
          fullWidth
          disabled={isLoading}
          sx={{
            backgroundColor: "rgb(117 171 173)",
            color: "#fff",
            padding: "0.8rem",
          }}
        >
          {isLoading ? <CircularProgress size={20}/>:"Create Channel"}
        </Button>
      </form>
    </Box>
  );
};

export default CreateChannel;
