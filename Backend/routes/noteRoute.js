const {addNote, getNotes, updateNotes, deleteNote, getNoteById, getNoteUploadFile} = require("../controllers/notesController")
const { verifyToken, requirePermission } = require("../middleware/authMiddleware")
const router = require("express").Router()

router.use(verifyToken, requirePermission("chat:note"))

router.post("/addNote/:id",addNote)
router.post("/addNoteFiles/:id",getNoteUploadFile)
router.get("/getNotes/:id",getNotes)
router.put("/editnotes/:id/:noteId",updateNotes)
router.delete("/deleteNote/:id/:noteId", deleteNote);
router.get("/getNoteById/:noteId", getNoteById);
module.exports= router