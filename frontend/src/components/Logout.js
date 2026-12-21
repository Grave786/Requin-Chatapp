import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BiPowerOff } from "react-icons/bi";
import axios from "axios";
import { logoutRoute } from '../utilis/APIRoutes';
import { getStoredUser, clearAuthSession } from '../utilis/authStorage';
import { ConfirmDialog } from "./ui";

function Logout() {
  const navigate = useNavigate();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  
  const handleClick = async () => {
    setIsLoggingOut(true);
    try {
      const storedUser = getStoredUser();
      const id = storedUser ? JSON.parse(storedUser)?._id : null;
      if (id) {
        await axios.get(`${logoutRoute}/${id}`);
      }
    } catch (error) {
      console.error("Logout request failed:", error);
    } finally {
      clearAuthSession();
      setIsLoggingOut(false);
      setConfirmOpen(false);
      navigate("/login", { replace: true });
    }
  };

  return (
    <div className="cursor-pointer flex flex-col gap-1">
      <button
        type="button"
        onClick={() => setConfirmOpen(true)}
        className="flex justify-center items-center text-black mt-7"
      >
        <BiPowerOff className="xs:text-4xl md:text-5xl" />
      </button>

      <ConfirmDialog
        open={confirmOpen}
        title="Log out?"
        message="Log out? You will need to sign in again."
        confirmLabel="Log out"
        tone="danger"
        loading={isLoggingOut}
        onConfirm={handleClick}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}

export default Logout;
