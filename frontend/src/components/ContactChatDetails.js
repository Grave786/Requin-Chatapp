import React from "react";
import { RxCross2 } from "react-icons/rx";
import { CgProfile } from "react-icons/cg";
import { MdOutlinePhotoCamera } from "react-icons/md";

const ContactChatDetails = ({
  OpenContactDetails,
  closeContactDetails,
  currentChat,
}) => {
  return (
    // <>
    //   {/* Overlay */}
    //   <div
    //     className={`fixed inset-0 bg-black opacity-50 z-40 ${
    //       OpenContactDetails ? "block" : "hidden"
    //     }`}
    //     onClick={closeContactDetails}
    //   ></div>

    //   {/* Sliding Details Panel */}
    //   <div
    //     className={`fixed top-0 right-0 h-full bg-white z-[1000] md:w-[30%] xs:w-full transform transition-transform duration-700 ease-in-out overflow-y-auto shadow-lg ${
    //       OpenContactDetails ? "translate-x-0" : "translate-x-full"
    //     }`}
    //   >
    //     <div className="flex flex-col items-center">
    //       {/* Header Section */}
    //       <div className="w-full h-40 bg-gradient-to-r from-[#39ADEB] to-[#1696DB] relative">
    //         <RxCross2
    //           size="2rem"
    //           className="absolute top-4 right-4 text-white cursor-pointer hover:text-gray-300 transition duration-300"
    //           onClick={closeContactDetails}
    //         />
    //         {currentChat?.profilePicture ? (
    //           <img
    //             src={currentChat.profilePicture}
    //             alt="Profile"
    //             className="absolute w-24 h-24 rounded-full border-4 border-white shadow-lg -bottom-12 left-1/2 transform -translate-x-1/2"
    //           />
    //         ) : (
    //           <CgProfile className="absolute w-24 h-24 text-gray-300 border-4 border-white rounded-full shadow-lg -bottom-12 left-1/2 transform -translate-x-1/2" />
    //         )}
    //       </div>

    //       {/* Profile Info */}
    //       <div className="mt-16 text-center">
    //         <h2 className="text-gray-900 text-2xl font-bold">
    //           {currentChat?.username || "Unknown User"}
    //         </h2>
    //         <p className="text-gray-600">{currentChat?.email || "No email provided"}</p>
    //       </div>

    //       {/* Followers/Following
    //       <div className="flex justify-center gap-8 mt-4 text-gray-700 text-sm">
    //         <div className="flex flex-col items-center">
    //           <span className="font-bold text-lg">{currentChat?.followers || 0}</span>
    //           <span>Followers</span>
    //         </div>
    //         <div className="flex flex-col items-center">
    //           <span className="font-bold text-lg">{currentChat?.following || 0}</span>
    //           <span>Following</span>
    //         </div>
    //       </div> */}

    //       {/* Details Section */}
    //       <div className="mt-6 bg-white rounded-2xl shadow-lg p-6 w-[90%]">
    //         <h2 className="text-gray-800 text-xl font-bold mb-4">Details</h2>
    //         <div className="flex flex-col gap-4 text-gray-700 text-base">
    //           <div className="flex justify-between">
    //             <span className="font-medium">Name:</span>
    //             <span>
    //               {currentChat?.firstName || "N/A"} {currentChat?.lastName || ""}
    //             </span>
    //           </div>
    //           <div className="flex justify-between">
    //             <span className="font-medium">Role:</span>
    //             <span>{currentChat?.role || "N/A"}</span>
    //           </div>
    //         </div>
    //       </div>

    //       {/* About Section */}
    //       <div className="mt-6 bg-white rounded-2xl shadow-lg p-6 w-[90%]">
    //         <h2 className="text-gray-800 text-xl font-bold mb-4">About</h2>
    //         <p className="text-gray-700">
    //           {currentChat?.about || "No additional information provided."}
    //         </p>
    //       </div>
    //     </div>
    //   </div>
    // </>
    <>
      {/* Overlay */}
      <div
        className={`fixed inset-0 bg-black opacity-50 z-40 ${
          OpenContactDetails ? "block" : "hidden"
        }`}
        onClick={closeContactDetails}
      ></div>

      {/* Sliding Details Panel */}
      <div
        className={`fixed top-0 right-0 h-full bg-white z-[1000] md:w-[30%] xs:w-full transform transition-transform duration-700 ease-in-out overflow-y-auto shadow-lg ${
          OpenContactDetails ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex flex-col items-center p-6 text-center">
          {/* Header Section */}
          <div className="w-full h-40 bg-gradient-to-r from-[#39ADEB] to-[#1696DB] relative">
            <RxCross2
              size="2rem"
              className="absolute top-4 right-4 text-white cursor-pointer hover:text-gray-300 transition duration-300"
              onClick={closeContactDetails}
            />

            {/* Profile Icon or Group's Picture */}
            <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2">
              <div className="flex items-center justify-center relative w-38 h-38 rounded-full overflow-hidden border-3 border-white p-0">
                {/* Profile Picture or Placeholder */}
                {currentChat?.profilePicture ? (
                  <img
                    src={currentChat.profilePicture}
                    alt="Profile"
                    className="w-24 h-24 rounded-full mx-auto object-cover border-4 border-white shadow-lg"
                  />
                ) : (
                  <CgProfile className="w-24 h-24 text-gray-300 border-4 border-white rounded-full shadow-lg mx-auto" />
                )}
              </div>
            </div>
          </div>
          {/* Profile Info */}
          <div className="mt-4 text-center">
            <h2 className="text-gray-900 text-2xl font-bold">
              {currentChat?.username || "Unknown User"}
            </h2>
            <p className="text-gray-600">
              {currentChat?.email || "No email provided"}
            </p>
          </div>

          {/* Group Members Section
          <div className="mt-8 w-full px-4">
            <h3 className="text-xl font-medium border-b border-gray-300 text-green-500 text-left">
              Group Members
            </h3>
            <div className="mt-4">
              <div
                key={member.userId._id}
                className="text-white mt-2 flex items-center border-b border-gray-300 rounded-md p-2 justify-between"
              >
                <div className="flex items-center gap-3">
                  {member.userId.profilePicture ? (
                    <img
                      src={member.userId.profilePicture}
                      alt="User Profile"
                      className="w-10 h-10 rounded-full object-cover"
                    />
                  ) : (
                    <CgProfile className="text-white w-10 h-10" />
                  )}
                  <span className="text-black">{member.userId.username}</span>
                </div>
                {member.userId._id !== currentChat.groupAdmin._id && (
                  <FaTrash
                    onClick={() => {
                      handleRemoveParticipant(member.userId._id);
                    }}
                    className={`w-4 h-4 cursor-pointer text-red-500 ${
                      currentChat.groupAdmin._id === userDetails._id
                        ? "block"
                        : "hidden"
                    }`}
                  />
                )}
                {member.userId._id === currentChat.groupAdmin._id && (
                  <span className="ml-2 text-sm text-green-500 bg-green-100 px-2 py-0.5 rounded-full">
                    Group Admin
                  </span>
                )}
              </div>
            </div>
          </div> */}

          {/* Details Section */}
          <div className="mt-8 w-full px-4">
            <h2 className="text-xl font-medium border-b border-gray-300 text-grey-500 text-left" >Details</h2>
            <div className="mt-4">
              <div className="flex justify-between">
                <span className="font-medium">Name:</span>
                <span>
                  {currentChat?.firstName || "N/A"}{" "}
                  {currentChat?.lastName || ""}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-medium">Role:</span>
                <span>{currentChat?.role || "N/A"}</span>
              </div>
            </div>
          </div>

          {/* About Section */}
          <div className="mt-8 w-full px-4">
            <h2 className="text-xl font-medium border-b border-gray-300 text-grey-500 text-left">About</h2>
            <div className="mt-4">
            <p className="text-gray-700 text-left">
              {currentChat?.about || "No additional information provided."}
            </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default ContactChatDetails;
