import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import axios from "axios";
import ErrorRoute from './ErrorRoute';
import { registerRoute, fetchingCurrentUserDetails } from '../utilis/APIRoutes';
import { ReactComponent as Logo } from "../utilis/Images/newLogo.svg";
import { CgProfile } from "react-icons/cg";


function Register() {
  const navigate = useNavigate();
  const [role, setRole] = useState(undefined);
  const [currentUser, setCurrentUser] = useState(undefined);
  const [loading, setLoading] = useState(true)
  const [values, setValues] = useState({
    username: "",
    profilePicture:"",
    email: "",
    role: "",
    password: "",
    confirmPassword: ""
  });
  
  const toastOptions = {
    position: "top-right",
    autoClose: 5000,
    pauseOnHover: true,
    draggable: true,
    theme: "light",
  };

  // fetch currentUser
  useEffect(() => {
    const fetchCurrentUser = async () => {
      if (!localStorage.getItem("chat-app-user")) {
        navigate("/login");
      } else {
        const user = await JSON.parse(localStorage.getItem("chat-app-user"));
        setCurrentUser(user);
      }
    };
    fetchCurrentUser();
  }, [navigate]);

  useEffect(()=>{
    const fetchData = async () => {
      try {
        if (currentUser) {
            const response = await axios.get(`${fetchingCurrentUserDetails}/${currentUser}`);
            
            setRole(response.data.user.role);
            setLoading(false)
        }
    } catch (error) {
        //console.log("error", error);
        setLoading(false)
    }
    };
    fetchData()
  }, [currentUser]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const formData = new FormData()
    if (handleValidation()) {
      try {
        // const { password, profilePicture, username, email, role } = values;
        formData.append("profilePicture", values.profilePicture)
        formData.append("username",values.username)
        formData.append("email",values.email)
        formData.append("role",values.role)
        formData.append("password",values.password)


        const data = await axios.post(registerRoute, formData, {
          headers: { "Content-Type": "multipart/form-data" }
        });

       
        
        if (data.status === 400) {
          toast.error(data.message, toastOptions);
        }
        if (data.status === 200) {
          // localStorage.setItem("chat-app-user", JSON.stringify(data.data));
          // navigate("/");
          toast.success("user created successfully", toastOptions);
          document.getElementById("clear_form").reset();
          setValues({ ...values, profilePicture: "" });
        }
      } catch (error) {
        toast.error("Either username or email already present.", toastOptions);
      }
    }
  };

  const handleValidation = () => {
    const { password, confirmPassword, username, role, email } = values;
    if (password !== confirmPassword) {
      toast.error("Password and Confirm Password do not match", toastOptions);
      return false;
    } else if (username.length < 3) {
      toast.error("Username should be at least 3 characters long", toastOptions);
      return false;
    } else if (password.length < 8) {
      toast.error("Password should be at least 8 characters long", toastOptions);
      return false;
    } else if (email === "") {
      toast.error("Email is required", toastOptions);
      return false;
    } else if (role === "") {
      toast.error("Role is required", toastOptions);
      return false;
    }
    return true;
  };

  const handleChange = (event) => {
    if (event.target.name === "profilePicture") {
      setValues({ ...values, profilePicture: event.target.files[0] }); 
    } else {
      setValues({ ...values, [event.target.name]: event.target.value });
    }
  };

  if (loading) {
    return (
      <div className="relative flex min-h-screen items-center justify-center">
        <svg className="motion-reduce:hidden animate-spin h-10 w-10 text-greenAccent" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8h8a8 8 0 01-8 8v-8H4z"></path>
        </svg> 
        <span className="ml-4 text-xl text-greenAccent">Loading...</span>
      </div>
    );
  }
  

  return (
    <>
      {role === "admin" ? (
        <div className="relative flex min-h-screen items-center justify-center bg-[#314559] p-2 z-30 bg-greenPrimary text-white xs:w-full lg:w-5/6 ml-auto overflow-x-hidden">
          <div className="w-full max-w-lg md:max-w-xl lg:max-w-2xl h-[650px] p-6 space-y-5 rounded-lg bg-[#222629] bg-opacity-70 backdrop-blur-md shadow-lg border border-grayAccent relative overflow-y-auto max-h-screen scrollbar-hidden">
            
            {/* Company Logo */}
            <div className="absolute top-0 left-1/2  sm:left-[8rem] md:left-[12rem]">
              <Logo className="w-40 h-24 md:w-52 md:h-28" />
            </div>
            
            {/* Title */}
            <h2 className="text-center relative text-3xl sm:text-4xl font-bold pt-16 text-greenAccent">Create Account</h2>
            <h3 className="text-center text-lg sm:text-xl font-semibold text-grayAccent p-0">Requin Group</h3>
  
            <form id="clear_form" onSubmit={handleSubmit} className="space-y-6">
              <div className="relative flex justify-center items-center">
                <input
                  type="file"
                  name="profilePicture"
                  id="profileIcon"
                  accept=".jpg, .jpeg, .png"
                  placeholder="profilePicture"
                  onChange={handleChange}
                  className="w-[6rem] h-[6rem] text-lg rounded-full hidden bg-[#474B4F] text-white border border-grayAccent focus:border-greenAccent outline-none transition duration-300 shadow-inner"
                />
                <label htmlFor="profileIcon" className={`w-[4rem] h-[4rem] rounded-full cursor-pointer ${values.profilePicture ? "hidden" : "block"}`}>
                  <CgProfile className="text-grayAccent" size="4rem" />
                </label>
                <div className={`w-[6rem] h-[6rem] rounded-full ${values.profilePicture ? "block" : "hidden"}`}>
                  {values.profilePicture && (
                    <img
                      src={URL.createObjectURL(values.profilePicture)}
                      alt="Profile Preview"
                      className="w-full h-full object-cover rounded-full"
                    />
                  )}
                </div>
              </div>
  
              {[{
                  name: "username", placeholder: "Username", type: "text"
                }, {
                  name: "email", placeholder: "Email", type: "email"
                }, {
                  name: "role", placeholder: "Enter Role", type: "text"
                }, {
                  name: "password", placeholder: "Password", type: "password"
                }, {
                  name: "confirmPassword", placeholder: "Confirm Password", type: "password"
                }].map((field) => (
                  <div className="relative" key={field.name}>
                    <input
                      type={field.type}
                      name={field.name}
                      placeholder={field.placeholder}
                      onChange={handleChange}
                      className="w-full p-3 sm:p-4 text-base sm:text-lg rounded-lg bg-[#474B4F] text-white border border-grayAccent focus:border-greenAccent outline-none transition duration-300 shadow-inner"
                    />
                  </div>
                ))}
  
              <button
                type="submit"
                className="w-full py-2 sm:py-3 text-lg sm:text-xl font-semibold rounded-lg bg-blue-500 text-white hover:bg-blue-600 transition duration-300"
              >
                Create Account
              </button>
            </form>
          </div>
        </div>
      ) : (
        <ErrorRoute />
      )}
      <ToastContainer />
    </>
  );
  
  
  
}

export default Register;
