const mongoose = require("mongoose")

const NotesSchema = new mongoose.Schema({
    title:{
        type:String
    },
    description:{
        type:String
    },
    tags:{
        type:[String],
        default:[]
    },
    user:{
       type: mongoose.Schema.Types.ObjectId,
        ref:"User"
    },
    isPinned: {
        type: Boolean,
        default: false,
      },
      image: {
        type: String,  // Storing the S3 image URL here
        default: null,
      },
  
    // images: {
    //     type: [String], // Array of image URLs
    //     default: [],
    //   },
    date:{
        type: Date,
        default:Date.now
    }
})

module.exports = mongoose.model("Notes",NotesSchema)