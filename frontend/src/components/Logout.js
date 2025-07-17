import React from "react";
import { useNavigate } from "react-router-dom";
import { BiPowerOff } from "react-icons/bi";
import axios from "axios";
import { logoutRoute } from '../utilis/APIRoutes';

function Logout() {
  const navigate = useNavigate();
  
  const handleClick = async () => {
    const id = await JSON.parse(localStorage.getItem("chat-app-user"))._id;
    const data = await axios.get(`${logoutRoute}/${id}`);
    if (data.status === 200) {
      localStorage.clear();
      navigate("/login");
    }
  };

  return (
    <div className="cursor-pointer flex flex-col gap-1">
    <button
      onClick={handleClick}
      className="flex justify-center items-center text-black mt-7"
    >
      <BiPowerOff className="xs:text-4xl md:text-5xl" />
    </button>
    </div>
  );
}

export default Logout;
