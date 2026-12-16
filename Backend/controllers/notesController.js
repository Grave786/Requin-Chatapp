const Notes = require("../models/notesModel");
const { hydrateDocsWithHrmsUsers } = require("../utils/hrmsIdentityResolver");
const {
  validateUploadFile,
  buildUniqueObjectKey,
  uploadPrivateObject,
  signSpacesUrl,
} = require("../utils/fileUploadGuard");

const addNote = async (req, res, next) => {
  try {
    const ownerId = String(req.identity?.subjectId || "");
    if (!ownerId || (req.params.id && String(req.params.id) !== ownerId)) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const uploadFiles = req.files
    const { title, description, tags } = req.body;

    // Validate required fields
    if (!title || !description) {
      return res.status(400).json({ error: "All fields are required" });
    }
    let imageUrl = null;
    if (uploadFiles?.image) {
      const validation = validateUploadFile(uploadFiles.image, {
        maxSizeBytes: 5 * 1024 * 1024,
      });
      if (!validation.ok) {
        return res.status(400).json({ success: false, message: validation.error });
      }
      const key = buildUniqueObjectKey("notes", validation.cleanName);
      const uploaded = await uploadPrivateObject({
        buffer: uploadFiles.image.data,
        key,
        contentType: validation.mime,
        originalName: validation.cleanName,
      });
      imageUrl = uploaded.Location;
    }
    const safeTags = Array.isArray(tags)
      ? tags.slice(0, 20).map((t) => String(t).slice(0, 50))
      : [];
    // Create a new note
    const notes = new Notes({
      title: String(title),
      description: String(description),
      tags: safeTags,
      user: ownerId,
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
    const ownerId = String(req.identity?.subjectId || "");
    if (!ownerId || (req.params.id && String(req.params.id) !== ownerId)) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const hasLimit =
      req.query.limit !== undefined && String(req.query.limit).trim() !== "";

    let query = Notes.find({ user: ownerId });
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

    const notes = await query.lean();

    if (notes.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No notes found for this user",
        data: [],
      });
    }
    const signedNotes = await Promise.all(
      notes.map(async (n) => ({
        ...n,
        image: n.image ? await signSpacesUrl(n.image) : null,
      }))
    );
    res
      .status(200)
      .json({
        success: true,
        message: "All notes retrieved successfully",
        data: signedNotes,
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
  const { noteId } = req.params;
  const ownerId = String(req.identity?.subjectId || "");

  try {
    // Find the note by noteId
    const note = await Notes.findById({ _id: noteId });
    if (!note) {
      return res.status(404).json({ error: "Note not found." });
    }
    if (note.user?.toString() !== ownerId) {
      return res.status(403).json({ success: false, message: "Forbidden: You can only update your own notes." });
    }

    // If a new image is uploaded, upload it and get the image URL
    let imageUrl = note.image;
    if (req.files?.image) {
      const validation = validateUploadFile(req.files.image, {
        maxSizeBytes: 5 * 1024 * 1024,
      });
      if (!validation.ok) {
        return res.status(400).json({ success: false, message: validation.error });
      }
      const key = buildUniqueObjectKey("notes", validation.cleanName);
      const uploaded = await uploadPrivateObject({
        buffer: req.files.image.data,
        key,
        contentType: validation.mime,
        originalName: validation.cleanName,
      });
      imageUrl = uploaded.Location;
    }

    const updates = {};
    if (title !== undefined) updates.title = String(title);
    if (description !== undefined) updates.description = String(description);
    if (tags !== undefined) {
      updates.tags = Array.isArray(tags)
        ? tags.slice(0, 20).map((t) => String(t).slice(0, 50))
        : [];
    }
    if (isPinned !== undefined) updates.isPinned = Boolean(isPinned);
    updates.image = imageUrl;

    // Update the note with the new data
    const updatedNote = await Notes.findByIdAndUpdate(
      { _id: noteId },
      { $set: updates },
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
        const { noteId } = req.params;
        const ownerId = String(req.identity?.subjectId || "");
        const note = await Notes.findById(noteId)
        if (!note) {
            return res.status(404).json({ success: false, message: "Note not found" });
        }
        if (note.user?.toString() !== ownerId) {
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
        const { noteId } = req.params;
        const ownerId = String(req.identity?.subjectId || "");
        
   // Find the note
   const rawNote = await Notes.findById({_id:noteId});
   if (!rawNote) {
       return res.status(404).json({ success: false, message: "Note not found" });
   }
   if (rawNote.user?.toString() !== ownerId) {
       return res.status(403).json({ success: false, message: "Forbidden: You cannot access another user's note" });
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
    const ownerId = String(req.identity?.subjectId || "");
    if (!ownerId || (req.params.id && String(req.params.id) !== ownerId)) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    // Get uploaded files and note data
    const uploadNoteFiles = req.files;
    const { title, description, tags } = req.body;

    // Handle file upload (image in this case)
    let imageUrl = null;
    if (uploadNoteFiles?.image) {
      const validation = validateUploadFile(uploadNoteFiles.image, {
        maxSizeBytes: 5 * 1024 * 1024,
      });
      if (!validation.ok) {
        return res.status(400).json({ status: 400, message: validation.error });
      }
      const key = buildUniqueObjectKey("notes", validation.cleanName);
      const uploaded = await uploadPrivateObject({
        buffer: uploadNoteFiles.image.data,
        key,
        contentType: validation.mime,
        originalName: validation.cleanName,
      });
      imageUrl = uploaded.Location;
    }

    const safeTags = Array.isArray(tags)
      ? tags.slice(0, 20).map((t) => String(t).slice(0, 50))
      : [];

    // Create a new note
    const newNote = new Notes({
      title: String(title || ""),
      description: String(description || ""),
      tags: safeTags,
      user: ownerId,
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
