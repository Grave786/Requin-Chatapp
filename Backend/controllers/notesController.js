const Notes = require("../models/notesModel");
const { hydrateDocsWithHrmsUsers } = require("../utils/hrmsIdentityResolver");
const AWS = require("aws-sdk");
const s3 = new AWS.S3({
  endpoint: "https://nyc3.digitaloceanspaces.com",
  region: "us-east-1",
  accessKeyId: process.env.AWS_ACCESSKEYID,
  secretAccessKey: process.env.AWS_SECRETACCESSKEY,
});

const addNote = async (req, res, next) => {
  try {
    const uploadFiles = req.files
    const { title, description, tags } = req.body;

    // Validate required fields
    if (!title || !description) {
      return res.status(400).json({ error: "All fields are required" });
    }
    let imageUrl = null;
    if (uploadFiles?.image) { // Check if the image is uploaded
      const awsUpload = await uploadNoteFileOnly(
        uploadFiles.image.data,
        `notes/${Date.now()}_${uploadFiles.image.name}`,
        uploadFiles.image.encoding
      );
      imageUrl = awsUpload.data; // Get the image URL from AWS S3 upload
    }
    // Create a new note
    const notes = new Notes({
      title,
      description,
      tags: tags || [],
      user: req.params.id,
      image:imageUrl
    });

    const savedNote = await notes.save();

    // Hydrate user details from HRMS
    const [populatedNote] = await hydrateDocsWithHrmsUsers([savedNote.toObject()], ["user"]);

    return res.json({
      status: 200,
      success: true,
      msg: "Notes added Successfully",
      data: populatedNote,
    });
  } catch (error) {
    console.error("Error creating note:", error);
    res
      .status(500)
      .json({ message: "Error creating note", error: error.message });
  }
};

const getNotes = async (req, res, next) => {
  try {
    const hasLimit =
      req.query.limit !== undefined && String(req.query.limit).trim() !== "";

    let query = Notes.find({ user: req.params.id });
    if (hasLimit) {
      const parsedLimit = parseInt(req.query.limit, 10);
      const limit = Math.min(
        50,
        Math.max(1, Number.isNaN(parsedLimit) ? 20 : parsedLimit)
      );
      const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
      query = query
        .sort({ isPinned: -1, date: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit);
    } else {
      query = query.sort({ isPinned: -1, date: -1 });
    }

    const notes = await query;

    if (notes.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No notes found for this user",
        data: [],
      });
    }
    res
      .status(200)
      
      .json({
        success: true,
        message: "All notes retrieved successfully",
        data: notes,
      });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error getting note", error: error.message });
  }
};

// const updateNotes = async (req, res, next) => {
//   const { title, description, tags, isPinned } = req.body;
//   const { id, noteId } = req.params;
//   try {
//     const note = await Notes.findById({ _id: noteId });
//     if (!note) {
//       return res.status(404).json({ error: "Note not found." });
//     }
//     if (note.user.toString() !== id) {
//       return res
//         .status(401)
//         .json({ success: false, message: "You Can update only own note" });
//     }
//     const notes = await Notes.findByIdAndUpdate(
//       { _id: noteId },
//       {
//         $set: {
//           title,
//           description,
//           tags,
//           isPinned,
//         },
//       },
//       { new: true }
//     );
//     return res
//       .status(200)
//       .json({
//         success: true,
//         message: "Notes Updates Successfully",
//         data: notes,
//       });
//   } catch (error) {
//     res
//       .status(500)
//       .json({ message: "Error updating notes", error: error.message });
//   }
// };


const updateNotes = async (req, res, next) => {
  const { title, description, tags, isPinned } = req.body;
  const { id, noteId } = req.params;

  try {
    // Find the note by noteId
    const note = await Notes.findById({ _id: noteId });
    if (!note) {
      return res.status(404).json({ error: "Note not found." });
    }

    // If a new image is uploaded, upload it and get the image URL
    let imageUrl = note.image; // Keep the old image URL if no new image is uploaded
    if (req.files?.image) {
      // Upload the new image and get the URL
      const awsUpload = await uploadNoteFileOnly(
        req.files.image.data,
        `notes/${Date.now()}_${req.files.image.name}`,
        req.files.image.encoding
      );
      imageUrl = awsUpload.data; // Update the image URL with the new one
    }

    // Update the note with the new data
    const updatedNote = await Notes.findByIdAndUpdate(
      { _id: noteId },
      {
        $set: {
          title,
          description,
          tags,
          isPinned,
          image: imageUrl, // Update the image URL
        },
      },
      { new: true }
    );

    // Return the updated note with HRMS user details
    const [populatedNote] = await hydrateDocsWithHrmsUsers([updatedNote.toObject()], ["user"]);

    console.log("populatedNote",populatedNote);
    return res.status(200).json({
      success: true,
      message: "Note updated successfully",
      data: populatedNote,
    });
   
    
  } catch (error) {
    console.error("Error updating note:", error);
    res.status(500).json({ message: "Error updating note", error: error.message });
  }
};

const deleteNote = async(req,res,next) =>{
    try {
        const { id, noteId } = req.params;
        const note = await Notes.findById(noteId)
        if (!note) {
            return res.status(404).json({ success: false, message: "Note not found" });
        }
        if (note.user.toString() !== id) {
            return res.status(403).json({ success: false, message: "You do not have permission to delete this note" });
        }

        // Delete the note
        await Notes.findByIdAndDelete(noteId);

        res.status(200).json({
            success: true,
            message: "Note deleted successfully",
            data:note
        });
    } catch (error) {
        console.error("Error deleting note:", error);
        res.status(500).json({ success: false, message: "Error deleting note", error: error.message });
    }
};

const getNoteById = async(req,res,next) =>{
    try {
        const { id, noteId } = req.params;
        //console.log("req.params",req.params);
        
   // Find the note
   const rawNote = await Notes.findById({_id:noteId});
   if (!rawNote) {
       return res.status(404).json({ success: false, message: "Note not found" });
   }
   const [note] = await hydrateDocsWithHrmsUsers([rawNote.toObject()], ["user"]);

   console.log("note",note);
   
   // Return the note
   res.status(200).json({
       success: true,
       message: "Note retrieved successfully",
       data: note,
   });
} catch (error) {
   console.error("Error fetching note by ID:", error);
   res.status(500).json({ success: false, message: "Error fetching note", error: error.message });
}
};

const uploadNoteFileOnly = (fileContent, fileName, ContentEncoding) => {
  // Setting up S3 upload parameters
  var params = {
    Bucket: process.env.AWS_BUCKETNAME,
    Key: fileName,
    Body: fileContent,
    ACL:'public-read'
  };

  if (ContentEncoding) {
    params.ContentEncoding = ContentEncoding;
  }

  // Uploading files to the bucket
  return new Promise((resolve, reject) => {
    s3.upload(params, function (err, data) {
      if (err) {
        resolve({
          statusCode: 500,
          error: err,
        });
        return;
      }
      resolve({
        statusCode: 200,
        data: data.Location,
      });
    });
  });
};

const getNoteUploadFile = async (req, res) => {
  try {
    // Get uploaded files and note data
    const uploadNoteFiles = req.files;
    const { title, description, tags } = req.body;

    // Handle file upload (image in this case)
    let imageUrl = null;
    if (uploadNoteFiles?.image) { // Check if the image is uploaded
      const awsUpload = await uploadNoteFileOnly(
        uploadNoteFiles.image.data,
        `notes/${Date.now()}_${uploadNoteFiles.image.name}`,
        uploadNoteFiles.image.encoding
      );
      imageUrl = awsUpload.data; // Get the image URL from AWS S3 upload
    }

    // Create a new note
    const newNote = new Notes({
      title,
      description,
      tags: tags || [],
      user: req.params.id, // Assuming `req.params.id` holds the user ID
      image: imageUrl, // Save the image URL in the image field
    });

    // Save the note
    const savedNote = await newNote.save();

    // Hydrate user details from HRMS
    const [populatedNote] = await hydrateDocsWithHrmsUsers([savedNote.toObject()], ["user"]);

    return res.json({
      status: 200,
      success: true,
      msg: "Note added successfully",
      data: populatedNote, // Return the saved note with user details
    });
  } catch (error) {
    console.error("Error uploading note file:", error);
    return res.status(500).json({
      status: 500,
      message: "Error uploading note file",
      error: error.message,
    });
  }
};



module.exports = { addNote, getNotes, updateNotes,deleteNote,getNoteById,getNoteUploadFile };
