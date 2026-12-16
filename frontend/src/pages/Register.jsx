import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Camera } from 'lucide-react';
import { toast } from 'react-toastify';
import axios from "axios";
import ErrorRoute from './ErrorRoute';
import { registerRoute, fetchingCurrentUserDetails } from '../utilis/APIRoutes';
import { getStoredUser } from '../utilis/authStorage';
import logo_copy2 from "../utilis/Images/logo_copy2.png";
import { useTheme } from '../utilis/theme';
import { Spinner, ThemeToggle, IconButton, Avatar } from '../components/ui';


function Register() {
  const theme = useTheme();
  const navigate = useNavigate();
  const [role, setRole] = useState(undefined);
  const [currentUser, setCurrentUser] = useState(undefined);
  const [loading, setLoading] = useState(true)
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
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
      const storedUser = getStoredUser();
      if (!storedUser) {
        navigate("/login");
      } else {
        const user = JSON.parse(storedUser);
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
      <div className="rq-app flex min-h-screen items-center justify-center gap-3">
        <Spinner size={24} />
        <span className="text-sm text-rq-muted">Loading...</span>
      </div>
    );
  }

  return (
    <>
      {role === "admin" ? (
        <div className="rq-app relative min-h-screen flex items-center justify-center overflow-y-auto p-4">
          <div className="absolute top-4 right-4">
            <ThemeToggle />
          </div>
          <div className="max-w-md w-full rounded-2xl border border-rq-line bg-rq-sidebar p-8 shadow-xl rq-fade-in space-y-5">
            <div className="flex flex-col items-center text-center">
              <img
                src={theme === "dark" ? `${process.env.PUBLIC_URL}/white-logo.png` : logo_copy2}
                alt="Requin Chat"
                className="h-10 w-auto mb-3 object-contain"
              />
              <h2 className="text-xl font-bold text-rq-text">Create Account</h2>
              <p className="text-xs text-rq-muted mt-1">Register a new Requin Chat user</p>
            </div>

            <form id="clear_form" onSubmit={handleSubmit} className="space-y-4">
              <div className="flex justify-center">
                <div className="relative">
                  <Avatar
                    src={values.profilePicture ? URL.createObjectURL(values.profilePicture) : ""}
                    name={values.username || "U"}
                    size={64}
                  />
                  <input
                    type="file"
                    name="profilePicture"
                    id="profileIcon"
                    accept=".jpg, .jpeg, .png"
                    onChange={handleChange}
                    className="hidden"
                  />
                  <label
                    htmlFor="profileIcon"
                    className="absolute bottom-0 right-0 flex h-6 w-6 items-center justify-center rounded-full bg-rq-accent text-white cursor-pointer"
                    title="Upload profile picture"
                  >
                    <Camera size={12} />
                  </label>
                </div>
              </div>

              {[
                { name: "username", placeholder: "Username", type: "text" },
                { name: "email", placeholder: "Email", type: "email" },
                { name: "role", placeholder: "Enter Role (user / admin)", type: "text" },
              ].map((field) => (
                <div key={field.name}>
                  <input
                    type={field.type}
                    name={field.name}
                    placeholder={field.placeholder}
                    onChange={handleChange}
                    className="h-10 w-full rounded-lg bg-rq-elevated border border-rq-line px-3 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
                  />
                </div>
              ))}

              <div className="relative flex items-center">
                <input
                  type={showPassword ? "text" : "password"}
                  name="password"
                  placeholder="Password"
                  onChange={handleChange}
                  className="h-10 w-full rounded-lg bg-rq-elevated border border-rq-line pl-3 pr-10 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
                />
                <IconButton
                  icon={showPassword ? EyeOff : Eye}
                  label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((p) => !p)}
                  size={16}
                  className="absolute right-1 p-1.5"
                />
              </div>

              <div className="relative flex items-center">
                <input
                  type={showConfirmPassword ? "text" : "password"}
                  name="confirmPassword"
                  placeholder="Confirm Password"
                  onChange={handleChange}
                  className="h-10 w-full rounded-lg bg-rq-elevated border border-rq-line pl-3 pr-10 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
                />
                <IconButton
                  icon={showConfirmPassword ? EyeOff : Eye}
                  label={showConfirmPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowConfirmPassword((p) => !p)}
                  size={16}
                  className="absolute right-1 p-1.5"
                />
              </div>

              <button
                type="submit"
                className="w-full h-10 rounded-lg bg-rq-accent text-white text-sm font-medium hover:opacity-90 transition"
              >
                Create Account
              </button>
            </form>
          </div>
        </div>
      ) : (
        <ErrorRoute />
      )}
    </>
  );
  
  
  
}

export default Register;
