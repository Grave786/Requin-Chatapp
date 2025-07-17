import React from 'react';

const ProfilePopup = ({ selectedMessageId, selectedUser, ListView }) => {

  return (
    <>
      <div className={`${ListView ? "hidden" : "inline-block absolute top-10 left-8 bg-[#f0eff4] text-slate-700 p-2 rounded-lg shadow-lg z-50"}`}>
        <p className='text-2xl font-bold break-words'>{selectedMessageId && `${selectedUser}`}</p>
      </div>
    </>
  );
};

export default ProfilePopup;
