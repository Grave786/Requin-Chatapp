import React, { useState } from 'react';
import { Avatar } from '../components/ui';
import ProfilePanel from '../components/profile/ProfilePanel';

const Profile = ({ currentUser, userDetails }) => {
  const [openProfile, setOpenProfile] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpenProfile(true)}
        className={`inline-flex items-center justify-center rounded-full p-0.5 border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent ${
          openProfile
            ? "ring-2 ring-rq-accent border-rq-accent bg-rq-accent-soft"
            : "border-rq-line hover:ring-2 hover:ring-rq-accent"
        }`}
        aria-label="Profile"
        aria-expanded={openProfile}
      >
        <Avatar
          src={userDetails?.profilePicture}
          name={userDetails?.username || ""}
          size={36}
        />
      </button>

      <ProfilePanel
        open={openProfile}
        onClose={() => setOpenProfile(false)}
        user={userDetails}
      />
    </>
  );
};

export default Profile;
