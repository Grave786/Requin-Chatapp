import React from 'react';
import ErrorPage from '../utilis/Images/ErrorImage.gif';
import { useNavigate } from 'react-router-dom';

const ErrorRoute = () => {
  const navigate = useNavigate();

  const handleClick = () => {
    navigate("/");
  };

  return (
    <div className="h-screen w-screen bg-[#d7e3fc] flex items-center justify-center">
      <div className="flex flex-col items-center">
        <img src={ErrorPage} alt="Error" className="p-8 w-[900px] h-[700px] sm:w-full sm:h-auto sm:p-4" />
        <button 
          type="button" 
          onClick={handleClick} 
          className="mt-4 bg-[#d7e3fc] text-[#1a659e] border-none text-2xl py-4 px-8 sm:px-4 sm:text-base cursor-pointer">
          Go Home
        </button>
      </div>
    </div>
  );
};

export default ErrorRoute;
