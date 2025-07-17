import React, { useState, useEffect, useRef } from 'react';
import { CgProfile } from 'react-icons/cg';
import { RxCross2 } from "react-icons/rx";
import { RiUserSettingsFill } from "react-icons/ri";
import { FaCopy } from 'react-icons/fa';
import { useNavigate } from 'react-router-dom';
import ProfileSettings from '../components/ProfileSettings';

const Profile = ({currentUser, userDetails}) => {
    const [openProfile, setOpenProfile] = useState(false);
    const profileRef = useRef(null);
    const [openProfileSettings, setOpenProfileSettings] = useState(false);
    const [onClose, setOnClose] = useState(false)

   
    
    
    const copyIdToClipboard = () => {
        navigator.clipboard.writeText(userDetails?._id);
        alert("User ID copied to clipboard");
    };

    const handleClickOutside = (event) => {
        if (profileRef.current && !profileRef.current.contains(event.target)) {
            setOpenProfile(false);
        }
    };

    useEffect(() => {
        if (openProfile) {
            document.addEventListener('mousedown', handleClickOutside);
        } else {
            document.removeEventListener('mousedown', handleClickOutside);
        }
    }, [openProfile]);

    // const navigate = useNavigate()
    const GoToProfileSettings = () => {
        setOnClose(false); // Reset onClose when reopening ProfileSettings
        setOpenProfileSettings(true);
    }

    const closeProfileSettings = () => {
        setOpenProfileSettings(false);
        setOnClose(true);
    }
    return (
        <>
            <button onClick={() => setOpenProfile(!openProfile)} className={`text-greenAccent ${openProfile === true ? "hidden" : "block"}`}>
                    {
                        userDetails?.profilePicture ? (
                            <img src={userDetails?.profilePicture} alt='ProfilePicture' className='sm:w-8 sm:h-8 xs:h-4 xs:w-4 rounded-full border-2 border-white'/>
                        ) : (
                            <div className='flex justify-center items-center'>
                                <CgProfile size={"2rem"} className='text-gray-200' />
                            </div>
                        )
                    }
            </button>
            {openProfile && (
                <div ref={profileRef} className='absolute h-screen md:w-[36rem] w-screen top-0 right-0 bg-[#faf9f6]'>
                    <RxCross2 onClick={() => setOpenProfile(false)} size={"1.5rem"} className='absolute top-0 right-0 mx-2 my-2 cursor-pointer text-gray-950' />
                    <div className='flex justify-center items-center flex-col gap-3'>
                    {
                        userDetails?.profilePicture ? (
                            <img src={userDetails?.profilePicture} alt='ProfilePicture' className='md:w-40 md:h-40 lg:w-60 lg:h-60 xs:w-20 xs:h-20 rounded-full border-4 border-white'/>
                        ) : (
                            <div className='flex justify-center items-center'>
                                <CgProfile size={"8rem"} className='text-gray-200' />
                            </div>
                        )
                    }
                        
                        <div className='flex justify-center items-center flex-col gap-1'>
                            <h1 className='text-black font-extrabold text-3xl'>{userDetails?.username}</h1>
                            <p className='text-black font-semibold text-xl'>{userDetails?.email}</p>
                            <p className="text-black font-semibold text-xl flex items-center">
                                Id: {userDetails?._id}
                                <span className="ml-2">
                                    <FaCopy
                                        size={"1.5rem"}
                                        className="text-slate-400 cursor-pointer hover:text-slate-600"
                                        onClick={copyIdToClipboard}
                                    />
                                </span>
                            </p>
                        </div>
                    </div>
                    <div className='absolute bottom-4 right-4'>
                        <RiUserSettingsFill size={"2.5rem"} className='text-black cursor-pointer' onClick={()=>GoToProfileSettings()} />
                    </div>
                    {
                        openProfileSettings===true && <ProfileSettings 
                        openProfileSettings={openProfileSettings} 
                        closeProfileSettings={closeProfileSettings} 
                        onClose={onClose} 
                        currentUser={currentUser}/>
                    }
                    
                </div>
            )}
        </>
    );
};

export default Profile;
