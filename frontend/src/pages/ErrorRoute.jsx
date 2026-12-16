import React from 'react';
import ErrorPage from '../utilis/Images/ErrorImage.gif';
import { useNavigate } from 'react-router-dom';

const ErrorRoute = () => {
  const navigate = useNavigate();

  const handleClick = () => {
    navigate("/");
  };

  return (
    <div className="rq-app min-h-screen w-full flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl border border-rq-line bg-rq-sidebar p-8 text-center shadow-xl rq-fade-in">
        <p className="text-5xl font-bold text-rq-accent">404</p>
        <h1 className="mt-3 text-xl font-semibold text-rq-text">Page not found</h1>
        <p className="mt-2 text-sm text-rq-muted">
          The page you are looking for does not exist or you do not have access.
        </p>
        <button
          type="button"
          onClick={handleClick}
          className="mt-6 inline-flex items-center justify-center rounded-lg bg-rq-accent text-white px-5 py-2.5 text-sm font-medium hover:opacity-90 transition"
        >
          Back to Chat
        </button>
      </div>
    </div>
  );
};

export default ErrorRoute;
