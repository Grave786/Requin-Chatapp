import React, { useState, useEffect } from "react";
import axios from "axios";
import { CgProfile } from "react-icons/cg";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { MdOutlinePhotoCamera } from "react-icons/md";
import { updateUserDetails } from "../utilis/APIRoutes";

const ProfileEditForm = ({ currentUser, userDetails }) => {
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    profilePicture: "",
    personalMobile: "",
    workPhone: "",
    extension: "",
    employeeId: "",
    department: "",
    ReportingTo: "",
    designation: "",
  });

  useEffect(() => {
    if (userDetails) {
      setFormData({
        firstName: userDetails?.firstName || "",
        lastName: userDetails?.lastName || "",
        profilePicture: userDetails?.profilePicture || "",
        personalMobile: userDetails?.personalMobile || "",
        workPhone: userDetails?.workPhone || "",
        extension: userDetails?.extension || "",
        employeeId: userDetails?.employeeId || "",
        department: userDetails?.department || "",
        ReportingTo: userDetails?.ReportingTo || "",
        designation: userDetails?.designation || "",
      });
    }
  }, [userDetails]);

  const toastOptions = {
    position: "top-right",
    autoClose: 5000,
    pauseOnHover: true,
    draggable: true,
    theme: "light",
  };

  const handleChange = (event) => {
    event.preventDefault();
    setFormData({
      ...formData,
      [event.target.name]: event.target.value,
    });
  };

  const handleProfileChange = (event) => {
    if (event.target.files && event.target.files.length > 0) {
      const selectedFile = event.target.files[0];
      setFormData({
        ...formData,
        profilePicture: selectedFile,
      });
    }
  };

  const clearForm = () => {
    const form = document.getElementById("myForm");
    form.reset();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const dataToSubmit = new FormData();
    try {
      dataToSubmit.append("firstName", formData.firstName);
      dataToSubmit.append("lastName", formData.lastName);
      dataToSubmit.append("personalMobile", formData.personalMobile);
      dataToSubmit.append("profilePicture", formData.profilePicture);
      dataToSubmit.append("workPhone", formData.workPhone);
      dataToSubmit.append("extension", formData.extension);
      dataToSubmit.append("employeeId", formData.employeeId);
      dataToSubmit.append("department", formData.department);
      dataToSubmit.append("ReportingTo", formData.ReportingTo);
      dataToSubmit.append("designation", formData.designation);

      if (formData.profilePicture) {
        dataToSubmit.append("profilePicture", formData.profilePicture);
      }

      const response = await axios.post(
        `${updateUserDetails}/${currentUser}`,
        dataToSubmit,
        {
          headers: { "Content-Type": "multipart/form-data" },
        }
      );

      if (response.status === 400) {
        toast.error(response.data.message, toastOptions);
      }
      if (response.status === 200) {
        toast.success("user details updated successfully", toastOptions);
        document.getElementById("myForm").reset();
      }
    } catch (error) {
      toast.error("An error occurred. Please try again.", toastOptions);
    }
  };
  return (
    <div className="w-full md:w-5/6">
      <div className="h-auto md:h-[80vh] shadow-2xl m-4 md:m-12 rounded-lg overflow-y-auto">
        <div className="h-auto md:h-72 bg-slate-100 p-4">
          <div className="w-full h-10 justify-center items-center border-b-2">
            <h2 className="text-3xl font-semibold p-2">Profile</h2>
          </div>
          <div className="flex flex-col md:flex-row gap-4 md:gap-[30rem] items-center mt-5">
            <div className="flex flex-col md:flex-row gap-11 items-center">
              <div className="flex items-center justify-center relative w-48 h-48 rounded-full overflow-hidden border-8 border-white p-0">
                {userDetails?.profilePicture ? (
                  <img
                    src={userDetails?.profilePicture}
                    alt="profile picture"
                    className="h-48 w-48"
                  />
                ) : (
                  <CgProfile
                    size={"15rem"}
                    className="text-white cursor-pointer p-0"
                  />
                )}
                <div className="flex justify-center items-center w-32 h-32 bottom-0 bg-slate-700 hover:bg-gray-900 absolute z-10 rounded-full opacity-50 p-0 ml-1 translate-y-14 cursor-pointer">
                  <input
                    type="file"
                    name="profilePicture"
                    accept=".jpg, .jpeg, .png"
                    id="photos"
                    className="hidden"
                    onChange={handleProfileChange}
                  />
                  <label htmlFor="photos">
                    <MdOutlinePhotoCamera
                      size={"2.5rem"}
                      className="z-20 text-white mb-8 hover:text-[#03045e] cursor-pointer"
                    />
                  </label>
                </div>
              </div>
              <div className="mt-4 md:mt-10">
                <h1 className="text-2xl font-bold">{userDetails?.username}</h1>
                <p className="text-xl text-slate-600">{userDetails?.email}</p>
              </div>
            </div>
          </div>
        </div>
        {/* Contact Section */}
        <div className="bg-zinc-200 rounded-xl">
          <form id="myForm" onSubmit={handleSubmit}>
            <div className="h-20 flex items-center">
              <h1 className="md:text-xl text-base font-medium text-grayAccent p-2 md:ml-8 ml-1">
                <span className="text-black md:text-2xl text-lg ">
                  Accounts
                </span>{" "}
                changes made here will be reflected in your{" "}
                <span className="text-greenAccent md:text-2xl text-xl">
                  Requin Chat Account
                </span>
                .{" "}
              </h1>
            </div>
            <div className="h-auto md:h-96">
              <div className="w-full h-10 flex items-center bg-gray-200">
                <h2 className="text-3xl font-semibold p-2">Contact</h2>
              </div>

              <div className="flex flex-col md:flex-row flex-grow gap-4">
                <div className="flex flex-col gap-10 m-4 md:m-8">
                  <label className="text-xl font-medium text-slate-600">
                    First Name:
                    <input
                      type="text"
                      name="firstName"
                      className="h-12 p-2 rounded-md w-full mt-1"
                      placeholder="First Name"
                      onChange={handleChange}
                    />
                  </label>
                  <h2 className="text-xl font-medium text-slate-600">
                    Email:{" "}
                    <span className="text-black">{userDetails?.email}</span>
                  </h2>
                  <label className="text-xl font-medium text-slate-600">
                    Personal Mobile:
                    <input
                      type="text"
                      name="personalMobile"
                      inputMode="numeric" // Enables numeric keypad on mobile devices
                      pattern="[0-9]*" // Ensures only digits are allowed
                      className="h-12 p-2 rounded-md w-full mt-1"
                      placeholder="Personal Mobile"
                      onChange={handleChange}
                    />
                  </label>
                </div>

                <div className="flex flex-col gap-4 m-4 md:m-8">
                  <label className="text-xl font-medium text-slate-600">
                    Last Name:
                    <input
                      type="text"
                      name="lastName"
                      className="h-12 p-2 rounded-md w-full mt-1"
                      placeholder="Last Name"
                      onChange={handleChange}
                    />
                  </label>
                  <label className="text-xl font-medium text-slate-600">
                    Work Phone:
                    <input
                      type="text"
                      name="workPhone"
                      className="h-12 p-2 rounded-md w-full mt-1"
                      placeholder="Work Phone"
                      onChange={handleChange}
                    />
                  </label>
                  <label className="text-xl font-medium text-slate-600">
                    Extension:
                    <input
                      type="text"
                      name="extension"
                      className="h-12 p-2 rounded-md w-full mt-1"
                      placeholder="Extension"
                      onChange={handleChange}
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Work Section */}
            <div className="h-auto md:h-96">
              <div className="w-full h-10 flex items-center bg-gray-200">
                <h2 className="text-3xl font-semibold p-2">Work</h2>
              </div>
              <div className="flex flex-col md:flex-row flex-grow">
                <div className="flex flex-col gap-4 m-4 md:m-8">
                  <label className="text-xl font-medium text-slate-600">
                    Designation:{" "}
                    <input
                      type="text"
                      name="designation"
                      className="h-12 p-2 rounded-md md:ml-3 w-full mt-1"
                      placeholder="Designation"
                      onChange={handleChange}
                    />
                  </label>
                  <label className="text-xl font-medium text-slate-600">
                    Reporting To:{" "}
                    <input
                      type="text"
                      name="ReportingTo"
                      className="h-12 p-2 rounded-md md:ml-1 w-full mt-1"
                      placeholder="Reporting To"
                      onChange={handleChange}
                    />
                  </label>
                  <label className="text-xl font-medium text-slate-600">
                    Employee Id:{" "}
                    <input
                      type="text"
                      name="employeeId"
                      className="h-12 p-2 rounded-md md:ml-2 w-full mt-1"
                      placeholder="Employee Id"
                      onChange={handleChange}
                    />
                  </label>
                </div>
                <div className="flex flex-col gap-4 md:gap-12 m-4 md:m-8">
                  <label className="text-xl font-medium text-slate-600">
                    Department:
                    <input
                      type="text"
                      name="department"
                      className="h-12 p-2 rounded-md w-full mt-1"
                      placeholder="Department"
                      onChange={handleChange}
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Geo Location Section */}
            <div className="h-auto md:h-40">
              <div className="w-full h-10 flex items-center bg-gray-200">
                <h2 className="text-3xl font-semibold p-2">Geo Location</h2>
              </div>
              <div className="flex flex-col md:flex-row gap-4 md:gap-[45rem] mt-4 md:mt-10 ml-4 md:ml-6">
                <h2 className="text-xl font-medium text-slate-600">
                  Country: <span className="text-black ml-5">India</span>
                </h2>
                <h2 className="text-xl font-medium text-slate-600">
                  Time Zone:{" "}
                  <span className="text-black ml-5">Asia/Kolkata</span>
                </h2>
              </div>
            </div>
            {/* Additional Section */}
            <div className="h-auto md:h-40">
              <div className="w-full h-10 flex items-center bg-gray-200">
                <h2 className="text-3xl font-semibold p-2">Additional</h2>
              </div>
              <div className="flex flex-col md:flex-row gap-4 md:gap-[45rem] mt-4 md:mt-10 ml-4 md:ml-6">
                <h2 className="text-xl font-medium text-slate-600">
                  Language: <span className="text-black ml-5">English</span>
                </h2>
              </div>
            </div>
            <div className="flex flex-row md:gap-10 gap-6 h-40 p-10">
              <button
                type="reset"
                className="md:py-2.5 px-5 me-2 mb-2 w-44 md:text-3xl text-base font-normal text-gray-900 focus:outline-none bg-white rounded-full border
                                border-gray-200 hover:bg-gray-100 focus:z-10 focus:ring-4 focus:ring-gray-100"
                onClick={() => clearForm()}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="py-2.5 px-5 me-2 mb-2 w-52 md:text-2xl text-base font-normal text-white focus:outline-none bg-blue-600 rounded-full border
                                border-gray-200 hover:opacity-80 focus:z-10 focus:ring-4 focus:ring-gray-100"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      </div>
      <ToastContainer />
    </div>
  );
};

export default ProfileEditForm;
