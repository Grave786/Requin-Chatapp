const mongoose = require("mongoose")

const userSchema = new mongoose.Schema({
    username:{
        type:String,
        required:true,
        min:3,
        max:20,
        unique:true
    },
    firstName:{
        type:String,
    },
    lastName:{
        type:String,
    },
    profilePicture:{
        type:Object
    },
    personalMobile:{
        type:Number
    },
    workPhone:{
        type:Number
    },
    extension:{
        type:String
    }, 
    designation:{
        type:String
    },
    employeeId:{
        type:String
    },
    department:{
        type:String
    },
    ReportingTo:{
        type:String
    },
    email:{
        type:String,
        required:true,
        max:40,
        unique:true,
        lowercase:true
    },
    password:{
        type:String,
        min:8
    },
    hrmsIdentityId: {
        type: mongoose.Schema.Types.ObjectId,
        index: true,
    },
    hrmsIdentityType: {
        type: String,
        enum: ["Employee", "SuperAdmin"],
    },
    role:{
        type:String,
        required:true,
        enum:["user", "admin"],
        lowercase:true,
        default:"user"
    }   ,
    messages:[{
        type: String,
        ref: 'Messages',
    }]
});

module.exports = mongoose.model("User", userSchema)
