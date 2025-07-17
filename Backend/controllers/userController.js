const User = require("../models/userModel");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const AWS = require("aws-sdk");
require("dotenv").config();

const s3 = new AWS.S3({
  endpoint:"https://nyc3.digitaloceanspaces.com",
  region:"us-east-1",
  accessKeyId: process.env.AWS_ACCESSKEYID,
  secretAccessKey: process.env.AWS_SECRETACCESSKEY
});

const generateToken = user => {
  return jwt.sign(
      {id:user._id, role:user.role},
      process.env.SECRET_KEY,
      {
          expiresIn:"15d",
      }
  )
}

// register user starts
const register = async(req, res, next) => {
  try {
   const profilePicture = req.files;
   const {username, email, role, password} = req.body;

   const checkUserName = await User.findOne({username});
   
   if(checkUserName)
       return res.status(400).json({msg:"Username already present"});

   const checkEmail = await User.findOne({email});
   if(checkEmail)
       return res.status(400).json({msg:"Email already present"});
   
   const saltRounds = 10;
   
   const hashSalt = await bcrypt.genSalt(saltRounds);
  
   const hashPassword = await bcrypt.hash(password, hashSalt); 

   const user = {
       email,
       username,
       role, 
       password:hashPassword, 
       messages:[] 
   };
   
   if(profilePicture && profilePicture.profilePicture){
       const awsuploads = await uploadFileOnly(profilePicture?.profilePicture.data, profilePicture?.profilePicture.name, "");
       user.profilePicture = awsuploads.data;
   }

   const newUser = new User(user);
   await newUser.save();
   
   return res.json({
       status:200,
       message:"user created successfully",
       data: user,
   })
  }catch (error) {
   console.log("error", error)
   return res.status(400).json({
       status:400,
       message:error.message
   })
   
  }
}

const uploadFileOnly = (fileContent, fileName, ContentEncoding) => {
  var params = {
  Bucket: process.env.AWS_BUCKETNAME,
  Key: `userProfileImage/${fileName}`, 
  Body: fileContent,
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

const login = async(req, res, next) => {
  try {
      const {username, password} = req.body
    
      
      const user = await User.findOne({username})
     
      
      
      if(!user)
          return res.status(400).json({msg:"Username or Password is incorrect"})

      const isPasswordValid = await bcrypt.compare(password, user.password)

      if(!isPasswordValid)
          return res.status(400).json({msg:"Username or Password is incorrect"})

      //get token
      const token = generateToken(user);

      return res.status(200).json({
          status:200,
          msg:"successfully login",
          token,
          data:user,
          
      })
  } catch (error) {
    console.log("error",error);
    
      return res.status(400).json({
          status:400,
          msg: error.msg
      })
  }
}

const getAllUsers = async(req, res) => {
  try {
      const users = await User.find({_id:{$ne: req.params.id}}).select([
          "username",
          "firstName",
          "lastName",
          "profilePicture",
          "personalMobile",
          "designation",
          "email", 
          "role",
          "_id",
          "messages"
      ])
      
      return res.json({
          status:200,
          users  
      })
  } catch (error) {
      return res.json({
          status:400,
          msg: error.msg
      })
  }
}


const logOut = (req, res, next) => {
  try {
  if (!req.params.id) return res.json({ msg: "User id is required " });
  onlineUsers.delete(req.params.id);
  return res.status(200).send();
  } catch (error) {
      return res.json({
          status:400,
          msg: error.msg
      })
  }
  }

  const updateUserDetails = async (req, res, next) => {
    try {
        const profilePictures = req.files?.profilePicture;
        let profilePicture;

        // Check if a profile picture was uploaded
        if (Array.isArray(profilePictures) && profilePictures.length > 0) {
            profilePicture = profilePictures[0];
        }

        // Extract fields from req.body
        const {
            firstName,
            lastName,
            personalMobile,
            workPhone,
            extension,
            employeeId,
            department,
            ReportingTo,
            designation
        } = req.body;

        // Update user details
        const user = await User.findByIdAndUpdate(
            req.params.id,
            {
                firstName,
                lastName,
                personalMobile,
                workPhone,
                extension,
                employeeId,
                department,
                ReportingTo,
                designation,
            },
            { new: true }
        );

        if (!user) {
            return res.status(404).json({
                status: 404,
                message: "User not found",
            });
        }

        // If a profile picture is uploaded, update it
        if (profilePicture) {
            const awsuploads = await ReuploadFileOnly(profilePicture.data, profilePicture.name, "");
            user.profilePicture = awsuploads.data;
        }

        // Save the user document if any changes were made
        await user.save();
        
        return res.json({
            status: 200,
            message: "User Profile Updated",
            user,
        });
    } catch (error) {
        return res.status(400).json({
            status: 400,
            message: error.message,
        });
    }
};

const ReuploadFileOnly = (fileContent, fileName, ContentEncoding) => {
  var params = {
    Bucket: process.env.AWS_BUCKETNAME,
    Key: `userProfileImage/${fileName}`,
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

// Fetching user details API
const fetchingCurrentUserDetails = async(req, res, next) => {
  try {
      const user = await User.findById(req.params.id).select([
          "username",
          "email",
          "role",
          "firstName",
          "lastName",
          "profilePicture",
          "personalMobile",
          "designation",
          "workPhone",
          "extension",
          "employeeId",
          "department",
          "ReportingTo",
      ])

      return res.json({
          status:200,               
          message: "fetched successfully",
          user
      })
  } catch (error) {
      return res.json({
          status:400,
          message: error.message
      })
  }
  
}

const allUsers = async (req, res, next) => {
  try {
    const keyword = req.query.search
      ? {
          $or: [{ username: { $regex: req.query.search, $options: "i" } }],
        }
      : {};

    const users = await User.find(keyword).find({ _id: { $ne: req.user } });

    res.status(200).json(users);
  } catch (error) {
    res.status(500).json({ message: "Server Error", error: error.message });
  }
};

module.exports = {
  register,
  login,
  getAllUsers,
  logOut,
  updateUserDetails,
  fetchingCurrentUserDetails,
  allUsers,
};
