import React, { useState, useEffect } from "react";
import axios from "axios";
import { Camera } from "lucide-react";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { updateUserDetails } from "../utilis/APIRoutes";
import { Avatar } from "./ui";

const ProfileEditForm = ({ currentUser, userDetails, onCancel }) => {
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
    <div className="mt-6">
      <div className="flex items-center gap-4 pb-6 border-b border-rq-line">
        <div className="relative">
          <Avatar
            src={userDetails?.profilePicture}
            name={userDetails?.username || ""}
            size={72}
          />
          <input
            type="file"
            name="profilePicture"
            accept=".jpg, .jpeg, .png"
            id="photos"
            className="hidden"
            onChange={handleProfileChange}
          />
          <label
            htmlFor="photos"
            title="Change profile photo"
            className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full bg-rq-accent text-white shadow cursor-pointer hover:opacity-90 transition"
          >
            <Camera size={14} />
          </label>
        </div>
        <div>
          <h2 className="text-xl font-semibold text-rq-text">{userDetails?.username}</h2>
          <p className="text-sm text-rq-muted">{userDetails?.email}</p>
        </div>
      </div>

      <form id="myForm" onSubmit={handleSubmit} className="mt-6 space-y-6">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-rq-muted mb-3">
            Contact
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-rq-muted mb-1">First Name</label>
              <input
                type="text"
                name="firstName"
                value={formData.firstName}
                className="h-10 w-full rounded-lg bg-rq-panel border border-rq-line px-3 text-sm text-rq-text focus:border-rq-accent focus:outline-none"
                placeholder="First Name"
                onChange={handleChange}
              />
            </div>
            <div>
              <label className="block text-sm text-rq-muted mb-1">Last Name</label>
              <input
                type="text"
                name="lastName"
                value={formData.lastName}
                className="h-10 w-full rounded-lg bg-rq-panel border border-rq-line px-3 text-sm text-rq-text focus:border-rq-accent focus:outline-none"
                placeholder="Last Name"
                onChange={handleChange}
              />
            </div>
            <div>
              <label className="block text-sm text-rq-muted mb-1">Email</label>
              <p className="h-10 flex items-center px-3 rounded-lg bg-rq-panel border border-rq-line text-sm text-rq-muted">
                {userDetails?.email}
              </p>
            </div>
            <div>
              <label className="block text-sm text-rq-muted mb-1">Personal Mobile</label>
              <input
                type="text"
                name="personalMobile"
                value={formData.personalMobile}
                inputMode="numeric"
                pattern="[0-9]*"
                className="h-10 w-full rounded-lg bg-rq-panel border border-rq-line px-3 text-sm text-rq-text focus:border-rq-accent focus:outline-none"
                placeholder="Personal Mobile"
                onChange={handleChange}
              />
            </div>
            <div>
              <label className="block text-sm text-rq-muted mb-1">Work Phone</label>
              <input
                type="text"
                name="workPhone"
                value={formData.workPhone}
                className="h-10 w-full rounded-lg bg-rq-panel border border-rq-line px-3 text-sm text-rq-text focus:border-rq-accent focus:outline-none"
                placeholder="Work Phone"
                onChange={handleChange}
              />
            </div>
            <div>
              <label className="block text-sm text-rq-muted mb-1">Extension</label>
              <input
                type="text"
                name="extension"
                value={formData.extension}
                className="h-10 w-full rounded-lg bg-rq-panel border border-rq-line px-3 text-sm text-rq-text focus:border-rq-accent focus:outline-none"
                placeholder="Extension"
                onChange={handleChange}
              />
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-rq-muted mb-3">
            Work
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-rq-muted mb-1">Designation</label>
              <input
                type="text"
                name="designation"
                value={formData.designation}
                className="h-10 w-full rounded-lg bg-rq-panel border border-rq-line px-3 text-sm text-rq-text focus:border-rq-accent focus:outline-none"
                placeholder="Designation"
                onChange={handleChange}
              />
            </div>
            <div>
              <label className="block text-sm text-rq-muted mb-1">Department</label>
              <input
                type="text"
                name="department"
                value={formData.department}
                className="h-10 w-full rounded-lg bg-rq-panel border border-rq-line px-3 text-sm text-rq-text focus:border-rq-accent focus:outline-none"
                placeholder="Department"
                onChange={handleChange}
              />
            </div>
            <div>
              <label className="block text-sm text-rq-muted mb-1">Reporting To</label>
              <input
                type="text"
                name="ReportingTo"
                value={formData.ReportingTo}
                className="h-10 w-full rounded-lg bg-rq-panel border border-rq-line px-3 text-sm text-rq-text focus:border-rq-accent focus:outline-none"
                placeholder="Reporting To"
                onChange={handleChange}
              />
            </div>
            <div>
              <label className="block text-sm text-rq-muted mb-1">Employee Id</label>
              <input
                type="text"
                name="employeeId"
                value={formData.employeeId}
                className="h-10 w-full rounded-lg bg-rq-panel border border-rq-line px-3 text-sm text-rq-text focus:border-rq-accent focus:outline-none"
                placeholder="Employee Id"
                onChange={handleChange}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-rq-line">
          <button
            type="reset"
            className="bg-rq-panel text-rq-text border border-rq-line rounded-lg px-4 py-2 text-sm font-medium hover:bg-rq-hover transition"
            onClick={() => {
              clearForm();
              onCancel?.();
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="bg-rq-accent text-white rounded-lg px-4 py-2 text-sm font-medium hover:opacity-90 transition"
          >
            Save Changes
          </button>
        </div>
      </form>
      <ToastContainer />
    </div>
  );
};

export default ProfileEditForm;
