const {addNote, getNotes, updateNotes, deleteNote, getNoteById, getNoteUploadFile} = require("../controllers/notesController")
const router = require("express").Router()

router.post("/addNote/:id",addNote)
router.post("/addNoteFiles/:id",getNoteUploadFile)
router.get("/getNotes/:id",getNotes)
router.put("/editnotes/:id/:noteId",updateNotes)
router.delete("/deleteNote/:id/:noteId", deleteNote);
router.get("/getNoteById/:noteId", getNoteById);
module.exports= router