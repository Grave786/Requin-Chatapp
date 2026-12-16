import React, {useState, useEffect} from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { toast } from 'react-toastify';
import axios from "axios";
import { registerRoute } from '../utilis/APIRoutes';
import logo_copy2 from "../utilis/Images/logo_copy2.png";
import { useTheme } from "../utilis/theme";
import { IconButton, ThemeToggle } from "../components/ui";

function CreateUser() {
    const theme = useTheme();
    const navigate= useNavigate();
    
    const [values, setValues] = useState({
      username:"",
      email:"",
      role:"",
      password:"",
      confirmPassword:"",
    })
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    const toastOptions = {
      position:"top-right",
      pauseOnHover:"true",
      draggale: "true",
      theme:"light"
    }

    const ClickArrow = () => {
      navigate("/admin-panel")
    }
    
    const handleSubmit = async(event) => {
      event.preventDefault();
      if(handleValidation()){
        try {
        const {password, username, email, role} = values
        const {data} = await axios.post(registerRoute,{
          username,
          email,
          role,
          password
        })
        console.log("data", data);
        if(data.status === 400){
          toast.error(data.msg, toastOptions)
        }
        if(data.status === 200){
          console.log("data",data)
          localStorage.setItem("chat-app-user", JSON.stringify(data.data))
          navigate("/")
        }
        } catch (error) {
          toast.error("An error occurred. Please try again.", toastOptions);
          console.log("error", error);
        }
        
        
      }
    }

    const handleValidation = () => {
      const {password, confirmPassword, username, role, email} = values;

      if(password!==confirmPassword){
        console.log("error");
        toast.error("Password and Confirm Password is not same",toastOptions);
        return false
      }else if(username.length<3){
        toast.error("Username should be greater than 3 characters",toastOptions);
        return false
      }else if(password.length<8){
        toast.error("Password should be equal to or greater than 8 characters",toastOptions);
        return false
      }else if(email===""){
        toast.error("Email is required",toastOptions)
        return false
      }else if(role===""){
        toast.error("Enter the role",toastOptions)
        return false
      }

      return true
    }
    const handleChange = (event) => {
        setValues({...values,[event.target.name]:event.target.value});
        
    }

  return (
    <>
      <div className='rq-app relative flex min-h-screen w-full items-center justify-center overflow-y-auto p-4'>
        <div className='absolute top-4 left-4'>
          <IconButton icon={ArrowLeft} label="Back to Admin Panel" onClick={() => ClickArrow()} />
        </div>
        <div className='absolute top-4 right-4'>
          <ThemeToggle />
        </div>
        <div className='max-w-md w-full rounded-2xl border border-rq-line bg-rq-sidebar p-8 shadow-xl rq-fade-in space-y-6'>
          <div className='flex flex-col items-center text-center'>
            <img
              src={theme === "dark" ? `${process.env.PUBLIC_URL}/white-logo.png` : logo_copy2}
              alt="Requin Chat"
              className='h-10 w-auto mb-3 object-contain'
            />
            <h1 className="text-xl font-bold text-rq-text">Create New User</h1>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            <input
              type="text"
              placeholder="Username"
              name="username"
              onChange={(e)=>handleChange(e)}
              className="h-10 w-full rounded-lg bg-rq-elevated border border-rq-line px-3 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
            />
            <input
              type="file"
              placeholder="UserProfile"
              name="UserProfile"
              onChange={(e)=>handleChange(e)}
              className="w-full text-xs text-rq-muted file:mr-3 file:rounded-lg file:border-0 file:bg-rq-elevated file:px-3 file:py-2 file:text-xs file:font-medium file:text-rq-text"
            />
            <input 
              type='email' 
              placeholder='Email' 
              name='email' 
              onChange={(e)=>handleChange(e)}
              className="h-10 w-full rounded-lg bg-rq-elevated border border-rq-line px-3 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
            />
            <input 
              type='text' 
              placeholder='Enter role' 
              name='role' 
              onChange={(e)=>handleChange(e)}
              className="h-10 w-full rounded-lg bg-rq-elevated border border-rq-line px-3 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
            />
            <div className="relative flex items-center">
              <input
                type={showPassword ? "text" : "password"}
                placeholder="Password"
                name="password"
                onChange={(e)=>handleChange(e)}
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
                placeholder='Confirm Password' 
                name='confirmPassword' 
                onChange={(e)=>handleChange(e)}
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
              Create User
            </button>
          </form>
        </div>
      </div>
    </>
  )
}

export default CreateUser
