// import React, { useState, useEffect } from 'react';
// import axios from 'axios';
// import { useNavigate } from 'react-router-dom';
// import { allUsersRoute, fetchingCurrentUserDetails } from '../utilis/APIRoutes';
// import { IoChevronBackSharp } from "react-icons/io5";
// import ErrorRoute from './ErrorRoute';
// import { CgProfile } from "react-icons/cg"; 
// import UserProfilePopUps from '../components/UserProfilePopUps';

// const GetAllUsers = () => {
//     const navigate = useNavigate();
//     const [AllUsers, setAllUsers] = useState([]);
//     const [loading, setLoading] = useState(true);
//     const [currentUser, setCurrentUser] = useState(undefined);
//     const [role, setRole] = useState(undefined);
//     const [openProfile, setOpenProfile] = useState(false);
//     const [userId, setUserId] = useState(undefined);

//     useEffect(() => {
//         const fetchCurrentUser = async () => {
//             if (!localStorage.getItem("chat-app-user")) {
//                 navigate("/login");
//             } else {
//                 const user = await JSON.parse(localStorage.getItem("chat-app-user"));
//                 setCurrentUser(user);
//             }
//         };
//         fetchCurrentUser();
//     }, [navigate]);

//     useEffect(() => {
//         const fetchData = async () => {
//             try {
//                 if (currentUser) {
//                     const response = await axios.get(`${fetchingCurrentUserDetails}/${currentUser}`);
//                     setRole(response.data.user.role);
//                 }
//             } catch (error) {
//                 console.log("error", error);
//             }
//         };
//         fetchData();
//     }, [currentUser]);

//     useEffect(() => {
//         const fetchContacts = async () => {
//             if (currentUser) {
//                 try {
//                     const response = await axios.get(`${allUsersRoute}/${currentUser}`);
//                     setAllUsers(response.data.users);
//                     setLoading(false);
//                 } catch (error) {
//                     console.error("Error fetching contacts:", error);
//                     setLoading(false);
//                 }
//             }
//         };
//         fetchContacts();
//     }, [currentUser]);

//     const ClickArrow = () => {
//         navigate("/admin-panel");
//     };

//     const CloseProfile = () => {
//         setOpenProfile(false);
//     };

//     if (loading) {
//         return (
//             <div className="relative flex min-h-screen items-center justify-center">
//                 <svg className="motion-reduce:hidden animate-spin h-10 w-10 text-greenAccent" viewBox="0 0 24 24">
//                     <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
//                     <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8h8a8 8 0 01-8 8v-8H4z"></path>
//                 </svg> 
//                 <span className="ml-4 text-xl text-greenAccent">Loading...</span>
//             </div>
//         );
//     }

//     return (
//         <>
//             {role === "admin" ? (
//                 <div 
//                 className="min-h-screen xs:w-full lg:w-5/6 ml-auto z-10 sm:pt-10 xs:p-4 overflow-y-auto scrollbar-thin scrollbar-thumb-greenAccent scrollbar-track-darkBackground"
//               >
//                     {/* Enhanced Heading Section */}
//                     <div className="flex flex-col items-center mb-6">
//                         <h1 className="sm:text-3xl xs:text-2xl lg:font-bold xs:p-2 sm:p-4 lg:p-2 lg:text-4xl text-center lg:text-shadow-sm text-greenAccent">All Users</h1>
//                         <p className="text-gray-400 text-sm sm:text-base xs:px-2 xs:mt-2 text-center">
//                             Manage and view all users in the system efficiently.
//                         </p>
//                     </div>

//                     {/* Glassmorphism container */}
//                     <div className="flex flex-col xs:gap-0 xs:pt-2 md:gap-3 md:pt-0 xs:justify-center xs:items-center lg:gap-4 mb-8 xs:h-[80vh] sm:h-[80vh] md:h-auto lg:h-auto w-auto overflow-y-auto bg-[#202731]/80 rounded-2xl py-4">

//                         {/* Flex wrapping grid */}
//                         <div className="flex flex-wrap xs:gap-4 md:grid md:grid-cols-2 lg:grid-cols-3 xs:justify-center xs:pt-4 xs:mt-[31rem] sm:mt-[36rem] sm:mb-2 md:mt-2 md:pt-0">
//                             {AllUsers?.map((user) => (
//                                 <div key={user._id}
//                                      className="border border-greenAccent bg-accent shadow-md xs:w-full sm:h-auto md:w-auto m-3 md:mb-0 rounded-lg flex xs:flex-col md:flex-row lg:gap-4 items-center cursor-pointer transform transition-all duration-300 hover:shadow-lg hover:scale-105"
//                                      onClick={() => {
//                                          setOpenProfile(!openProfile);
//                                          setUserId(user._id);
//                                      }}
//                                      style={{ scrollMarginTop: '2rem' }}
//                                 >
//                                     {/* User profile picture */}
//                                     <div className="flex justify-center items-center">
//                                         {user?.profilePicture ? 
//                                             (<img src={user.profilePicture} alt="userImage" className="rounded-full xs:w-20 xs:h-20 sm:w-24 sm:h-24 md:w-20 md:h-20 lg:w-24 lg:h-24 m-3 border-4 border-white"/>) :
//                                             (<CgProfile className="text-white xs:w-20 xs:h-20 sm:w-24 sm:h-24 md:w-20 md:h-20 lg:w-24 lg:h-24 xl:w-28 xl:h-28 m-2"/>)
//                                         }
//                                     </div>

//                                     {/* User information */}
//                                     <div className="flex flex-col md:justify-start xs:justify-center md:items-start xs:items-center md:pr-5 xs:pr-0">
//                                         <h1 className="py-2 text-sm sm:text-sm md:text-base lg:text-2xl font-medium break-words">{user.username}</h1>
//                                         <p className="text-xs sm:text-sm md:text-sm lg:text-base break-words">{user.email}</p>
//                                         <p className="py-1 text-xs sm:text-sm md:text-sm lg:text-base break-words">{user.role}</p>
//                                     </div>
//                                 </div>  
//                             ))}
//                         </div>
//                     </div>

//                     {openProfile && <UserProfilePopUps openProfile={openProfile} userId={userId} CloseProfile={CloseProfile}/>}
//                 </div>
//             ) : (
//                 <ErrorRoute />
//             )}
//         </>
//     );
// };

// export default GetAllUsers;




import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Users } from "lucide-react";
import { allUsersRoute, fetchingCurrentUserDetails } from '../utilis/APIRoutes';
import ErrorRoute from './ErrorRoute';
import UserProfilePopUps from '../components/UserProfilePopUps';
import { Avatar, IconButton, Spinner, EmptyState, ThemeToggle } from '../components/ui';

const GetAllUsers = () => {
    const navigate = useNavigate();
    const [AllUsers, setAllUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [currentUser, setCurrentUser] = useState(undefined);
    const [role, setRole] = useState(undefined);
    const [openProfile, setOpenProfile] = useState(false);
    const [userId, setUserId] = useState(undefined);

    useEffect(() => {
        const fetchCurrentUser = async () => {
            if (!localStorage.getItem("chat-app-user")) {
                navigate("/login");
            } else {
                const user = await JSON.parse(localStorage.getItem("chat-app-user"));
                setCurrentUser(user);
            }
        };
        fetchCurrentUser();
    }, [navigate]);

    useEffect(() => {
        const fetchData = async () => {
            try {
                if (currentUser) {
                    const response = await axios.get(`${fetchingCurrentUserDetails}/${currentUser}`);
                    setRole(response.data.user.role);
                }
            } catch (error) {
                console.log("error", error);
            }
        };
        fetchData();
    }, [currentUser]);

    useEffect(() => {
        const fetchContacts = async () => {
            if (currentUser) {
                try {
                    const response = await axios.get(`${allUsersRoute}/${currentUser}`);
                    setAllUsers(response.data.users);
                    setLoading(false);
                } catch (error) {
                    console.error("Error fetching contacts:", error);
                    setLoading(false);
                }
            }
        };
        fetchContacts();
    }, [currentUser]);

    const ClickArrow = () => {
        navigate("/admin-panel");
    };

    const CloseProfile = () => {
        setOpenProfile(false);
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
                <div className="rq-app h-screen overflow-y-auto rq-scroll flex flex-col">
                    <div className="h-16 px-6 border-b border-rq-line bg-rq-sidebar flex items-center justify-between shrink-0">
                        <div className="flex items-center gap-3">
                            <IconButton icon={ArrowLeft} label="Back to chat" onClick={() => navigate("/")} />
                            <div>
                                <h1 className="text-lg font-semibold text-rq-text">All Users</h1>
                            </div>
                        </div>
                        <ThemeToggle />
                    </div>

                    <div className="p-6 flex-1">
                        {!AllUsers || AllUsers.length === 0 ? (
                            <EmptyState icon={Users} title="No users found" />
                        ) : (
                            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                {AllUsers.map((user) => (
                                    <div
                                        key={user._id}
                                        className="rounded-xl border border-rq-line bg-rq-elevated p-4 flex items-center gap-3 cursor-pointer hover:bg-rq-hover transition"
                                        onClick={() => {
                                            setOpenProfile(!openProfile);
                                            setUserId(user._id);
                                        }}
                                    >
                                        <Avatar src={user?.profilePicture} name={user.username} size={44} />
                                        <div className="min-w-0 flex-1">
                                            <h2 className="text-sm font-semibold text-rq-text truncate">{user.username}</h2>
                                            <p className="text-xs text-rq-muted truncate">{user.email}</p>
                                            <span className="inline-block mt-1 text-[11px] font-medium bg-rq-accent-soft text-rq-accent rounded-full px-2 py-0.5">
                                                {user.role}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {openProfile && <UserProfilePopUps openProfile={openProfile} userId={userId} CloseProfile={CloseProfile}/>}
                </div>
            ) : (
                <ErrorRoute />
            )}
        </>
    );
};

export default GetAllUsers;
