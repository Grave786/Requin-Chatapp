
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import axios from "axios";
import { loginRoute, fetchingCurrentUserDetails } from '../utilis/APIRoutes';
import { ReactComponent as Logo } from "../utilis/Images/newLogo.svg";
import logo_copy2 from "../utilis/Images/logo_copy2.png";

function Login() {

  const navigate = useNavigate();
  const [values, setValues] = useState({
    username: "",
    password: "",
  });
  const [userRole, setUserRole] = useState();

  const toastOptions = {
    position: "top-right",
    autoClose: 5000,
    pauseOnHover: true,
    draggable: true,
    theme: "colored",
  };

  useEffect(() => {
    if (localStorage.getItem("chat-app-user")) {
      navigate("/");
    }
  }, [navigate]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (handleValidation()) {
      const { username, password } = values;
      try {
        const { data } = await axios.post(loginRoute, {
          username,
          password,
        });
        if (data.status === 400) {
          toast.error(data.msg, toastOptions);
        }
        if (data.status === 200) {
          localStorage.setItem("chat-app-user", JSON.stringify(data.data._id));
          
          // Fetch user role immediately after logging in
          const response = await axios.get(`${fetchingCurrentUserDetails}/${data.data._id}`);
          setUserRole(response.data.user.role);

          // Navigate based on user role
          if (response.data.user.role === "user") {
            navigate("/");
          } else if (response.data.user.role === "admin") {
            navigate("/admin-panel");
          }
        }
      } catch (error) {
        toast.error("An error occurred. Please try again.", toastOptions);
      }
    }
  };

  const handleValidation = () => {
    const { username, password } = values;
    if (password === "") {
      toast.error("Password is required", toastOptions);
      return false;
    } else if (username === "") {
      toast.error("Username is required", toastOptions);
      return false;
    }
    return true;
  };

  const handleChange = (event) => {
    setValues({ ...values, [event.target.name]: event.target.value });
  };

  return (
    <>
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-md p-8 space-y-6 rounded-lg bg-[#f8faff] shadow-2xl border border-gray-600">
          <div className='flex items-center justify-center space-x-24 top-0 pt-0 h-20 w-full'>
            <img src={logo_copy2} alt="" className='h-full w-40 object-cover'/>
          </div>
          <h2 className="text-center text-2xl font-bold text-gray-700">Chat Application</h2>
          <h3 className="text-center text-medium text-gray-500 mt-2">Enter Credentials to Login</h3>
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="relative">
              <input
                type="text"
                name="username"
                placeholder="Username"
                onChange={handleChange}
                className="w-full p-4 text-lg rounded-lg bg-[#e9e9e9] text-gray-700 border border-greenAccent focus:border-greenPrimary outline-none transition duration-200 shadow-inner"
              />
            </div>
            <div className="relative">
              <input
                type="password"
                name="password"
                placeholder="Password"
                onChange={handleChange}
                className="w-full p-4 text-lg rounded-lg bg-[#e9e9e9] text-gray-700 border border-greenAccent focus:border-greenPrimary outline-none transition duration-200 shadow-inner"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 text-lg font-semibold rounded-xl bg-[#0682f6] text-white hover:bg-gradient-to-l transition duration-200"
            >
              Login
            </button>
          </form>
        </div>
      </div>
      <ToastContainer />
    </>
  );
}

export default Login;

