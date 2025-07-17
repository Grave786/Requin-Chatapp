import React, {useEffect, useState} from 'react';
import { RxCross2 } from "react-icons/rx";
import { SlSettings } from "react-icons/sl";
import { CgProfile } from "react-icons/cg";
import { GoPencil } from "react-icons/go";
import { GrUserManager } from "react-icons/gr";
import { FiMenu } from "react-icons/fi";
import ProfileEditForm from './ProfileEditForm';
import axios from 'axios';
import { fetchingCurrentUserDetails } from '../utilis/APIRoutes';

        const ProfileSettings = ({openProfileSettings, closeProfileSettings, onClose, currentUser}) => {
            
            const [isSidebarOpen, setIsSidebarOpen] = useState(false);
            const [editProfile, setEditProfile] = useState(false);
            const [userDetails, setUserDetails] = useState();

            useEffect(()=>{
                const fetchData = async () => {
                    try {
                        const response = await axios.get(`${fetchingCurrentUserDetails}/${currentUser}`)
                        
                        setUserDetails(response.data.user)
                    } catch (error) {
                        //console to get the error
                    }
                };
                fetchData()
            }, [currentUser]);
            
            const toggleSidebar = () => {
                setIsSidebarOpen(!isSidebarOpen);
            };

            return (
                openProfileSettings && !onClose ?   
                (
                    <>
                    <div className='fixed inset-0 bg-black opacity-70 z-10'></div>
                <div className='bg-gray-100 md:w-[90%] md:h-[95%] w-[100%] h-[100%] fixed md:top-5 top-0 left-1/2 transform -translate-x-1/2 z-20 shadow-2xl overflow-y-auto'>
                    <div className='flex justify-between items-center w-full h-20 bg-gray-200 p-4'>
                        <div className='flex flex-row gap-2 ml-3'>
                            <SlSettings size={"2rem"} className='text-gray-400' />
                            <h1 className='text-3xl font-bold'>Personalize</h1>
                        </div>
                        <div className='flex items-center'>
                        <div className='lg:hidden mr-4' onClick={toggleSidebar}>
                                <FiMenu size={"2rem"} className='text-gray-500 cursor-pointer' />
                            </div>
                        <div className='bg-white rounded-full h-8 w-8 flex justify-center items-center hover:opacity-45 cursor-pointer mr-8'>
                            <RxCross2 size={"2.5rem"} className='text-gray-500' onClick={closeProfileSettings} />
                        </div>
                        </div>
                        
                    </div>
                    <div className='flex'>
                        {/* Sidebar */}
                        <div
                            className={`${
                                isSidebarOpen ? 'block' : 'hidden'
                            } lg:block md:w-1/6 w-4/6 md:h-auto h-[84rem] bg-white p-2 absolute md:relative lg:translate-x-0 top-0 left-0 z-40`}
                        >
                            <div className='flex flex-row gap-2 justify-center mt-12 text-slate-700 hover:bg-[#00b4d8] p-4 rounded-md'>
                                <div className='h-10 w-10 bg-gray-200 flex justify-center items-center rounded-full'>
                                    <GrUserManager size={"1.5rem"} />
                                </div>
                                <h2 className='text-xl font-bold'>Personal Information</h2>
                            </div>
                        </div>
                        {/* Main Content */}
                        {editProfile ?  (
                            <ProfileEditForm currentUser={currentUser} userDetails={userDetails}/>
                        ) : (
                            <div className='w-full md:w-5/6'>
                            <div className='h-[100vh]md:h-[80vh] shadow-2xl m-4 md:m-12 rounded-lg overflow-y-auto'>
                                {/* Profile Section */}
                                <div className='h-auto md:h-72 bg-slate-100 p-4'>
                                    <div className='flex w-full h-10 justify-center items-center md:justify-start border-b-2'>
                                        <h2 className="text-3xl font-semibold p-2">Profile</h2>
                                    </div>
                                    <div className='flex flex-col md:flex-row gap-4 md:gap-80 items-center mt-5'>
                                        <div className='flex flex-col md:flex-row gap-11 items-center'>
                                            
                                            <div className='flex items-center justify-center relative w-48 h-48 rounded-full overflow-hidden border-8 border-white p-0'>
                                                {userDetails?.profilePicture ? <img src={userDetails?.profilePicture}  alt='profile picture' className='h-48 w-48'/> : <CgProfile size={"15rem"} className='text-white cursor-pointer p-0' />}
                                                
                                            </div>
                                                <div className='mt-1 md:mt-10'>
                                                <h1 className='text-2xl font-bold'>{userDetails?.username}</h1>
                                                <p className='text-xl text-slate-600'>{userDetails?.email}</p>
                                            </div>
                                        </div>
                                        <div className='bg-[#4361ee] w-full md:w-48 h-14 flex justify-center items-center text-center rounded-full hover:opacity-80 cursor-pointer'>
                                            <GoPencil size={"1.5rem"} className='m-2 text-white' />
                                            <button className='text-xl font-semibold text-white cursor-pointer' onClick={()=>setEditProfile(true)}>Edit Profile</button>
                                        </div>
                                    </div>
                                </div>
                                {/* Contact Section */}
                                <div className='h-auto md:h-72'>
                                    <div className='w-full h-10 flex items-center bg-gray-200'>
                                        <h2 className="text-3xl font-semibold p-2">Contact</h2>
                                    </div>
                                    <div className='flex flex-col md:flex-row gap-0 md:gap-[34rem]'>
                                        <div className='flex flex-col gap-4 md:gap-12 m-2 md:m-8'>
                                            <h2 className='flex justify-between text-xl font-medium text-slate-600'>
                                                First Name: <span className='text-black ml-5'>{userDetails?.firstName}</span>
                                            </h2>
                                            <h2 className='flex justify-between text-xl font-medium text-slate-600'>
                                                Email: <span className='text-black ml-5'>{userDetails?.email}</span>
                                            </h2>
                                            <h2 className='flex justify-between text-xl font-medium text-slate-600 mb-2'>
                                                Personal Mobile: {userDetails?.personalMobile ? <span className='text-black ml-5'>{userDetails?.personalMobile}</span> : " - "}
                                            </h2>
                                        </div>
                                        <div className='flex flex-col gap-4 md:gap-12 m-2 md:m-8'>
                                            <h2 className='flex justify-between text-xl font-medium text-slate-600'>
                                                Last Name: <span className='text-black ml-5'>{userDetails?.lastName}</span>
                                            </h2>
                                            <h2 className='flex justify-between text-xl font-medium text-slate-600'>
                                                Work Phone: {userDetails?.workPhone ? <span className='text-black ml-5'>{userDetails?.workPhone}</span> : " - "}
                                            </h2>
                                            <h2 className='flex justify-between text-xl font-medium text-slate-600 pb-2'>
                                                Extension: {userDetails?.extension ? <span className='text-black ml-5'>{userDetails?.extension}</span> : " - "}
                                            </h2>
                                        </div>
                                    </div>
                                </div>
                                {/* Work Section */}
                                <div className='h-auto md:h-72'>
                                    <div className='w-full h-10 flex items-center bg-gray-200'>
                                        <h2 className="text-3xl font-semibold p-2">Work</h2>
                                    </div>
                                    <div className='flex flex-col md:flex-row gap-0 md:gap-[42rem]'>
                                        <div className='flex flex-col gap-4 md:gap-12 m-2 md:m-8'>
                                            <h2 className='flex justify-between text-xl font-medium text-slate-600'>
                                                Designation: {userDetails?.designation ? <span className='text-black ml-5'>{userDetails?.designation}</span> : " - "}
                                            </h2>
                                            <h2 className='flex justify-between text-xl font-medium text-slate-600'>
                                                Reporting To: {userDetails?.ReportingTo ? <span className='text-black ml-5'>{userDetails?.ReportingTo}</span> : " - "}
                                            </h2>
                                            <h2 className='flex justify-between text-xl font-medium text-slate-600 mb-2'>
                                                Employee Id: {userDetails?.employeeId ? <span className='text-black ml-5'>{userDetails?.employeeId}</span> : " - "}
                                            </h2>
                                        </div>
                                        <div className='flex flex-col gap-4 md:gap-12 m-2 md:m-8'>
                                            <h2 className='flex justify-between text-xl font-medium text-slate-600'>
                                                Department: {userDetails?.department ? <span className='text-black ml-5'>{userDetails?.department}</span> : " - "}
                                            </h2>
                                        </div>
                                    </div>
                                </div>
                                {/* Geo Location Section */}
                                <div className='h-auto md:h-40'>
                                    <div className='w-full h-10 flex items-center bg-gray-200'>
                                        <h2 className="text-3xl font-semibold p-2">Geo Location</h2>
                                    </div>
                                    <div className='flex flex-col md:flex-row gap-4 md:gap-[45rem] mt-4 md:mt-10 ml-2 mr-2 md:ml-6'>
                                        <h2 className='flex justify-between text-xl font-medium text-slate-600'>
                                            Country: <span className='text-black ml-5'>India</span>
                                        </h2>
                                        <h2 className='flex justify-between text-xl font-medium text-slate-600'>
                                            Time Zone: <span className='text-black ml-5'>Asia/Kolkata</span>
                                        </h2>
                                    </div>
                                </div>
                                {/* Additional Section */}
                                <div className='h-auto md:h-40'>
                                    <div className='w-full h-10 flex items-center bg-gray-200'>
                                        <h2 className="text-3xl font-semibold p-2">Additional</h2>
                                    </div>
                                    <div className='flex flex-col md:flex-row gap-4 md:gap-[45rem] mt-4 md:mt-10 ml-2 mr-2 md:ml-6'>
                                        <h2 className='flex justify-between text-xl font-medium text-slate-600'>
                                            Language: <span className='text-black ml-5'>English</span>
                                        </h2>
                                    </div>
                                </div>
                            </div>
                        </div>
                        )}
                        
                    </div>
                </div>
                </>) : null
            
            );
        };

        export default ProfileSettings;
