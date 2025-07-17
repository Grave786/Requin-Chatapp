// import React, { useState, useEffect } from 'react';
// import axios from 'axios';
// import { CgProfile } from 'react-icons/cg';
// import { useNavigate } from 'react-router-dom';
// import { allUsersRoute } from '../utilis/APIRoutes';
// import { RxCross2 } from "react-icons/rx";
// import { FaCopy } from 'react-icons/fa';

// const UserProfilePopUps = ({openProfile, userId, CloseProfile}) => {
//     const navigate = useNavigate();
//     const [AllUsers, setAllUsers] = useState([]);
//     const [currentUser, setCurrentUser] = useState(undefined);


//     const copyIdToClipboard = (id) => {
//         navigator.clipboard.writeText(id);
//         alert("User ID copied to clipboard");
//     }; 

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
//         const fetchContacts = async () => {
//             if (currentUser) {
//                 try {
//                     const response = await axios.get(`${allUsersRoute}/${currentUser}`);
//                     setAllUsers(response.data.users);
//                 } catch (error) {
//                     // console.error("Error fetching contacts:", error);
//                 }
//             }
//         };
//         fetchContacts();
//     }, [currentUser]);

//   return (
//     <>
//     {/* Background overlay */}
//     <div className={`fixed inset-0 bg-black opacity-50 z-40 ${openProfile ? 'block' : 'hidden'}`}></div>

//     {/* Centered popup */}
//     <div className={`fixed inset-0 flex justify-center items-center z-50 ${openProfile ? 'block' : 'hidden'}`}>
//       <div className="relative xs:h-[40rem] sm:h-[50rem] sm:w-[40rem] bg-[#fdfcf3] p-8 rounded-lg shadow-lg lg:ml-32">
//       <RxCross2 size={"2rem"} onClick={CloseProfile} className='absolute text-black top-2 right-2 cursor-pointer bg-[#ffefdb] rounded-full'/>
//         {
//             AllUsers?.map((user,index) => (
//              user._id === userId ? (
//                 <>
//                 {user.profilePicture ? 
//                 ( <img src={user.profilePicture} alt='profile' className="h-44 w-44 rounded-full shadow-md shadow-slate-400 flex justify-start items-start"/>) :
//                  <CgProfile size={"12rem"} className="text-slate-500 flex justify-start items-start"/>}

//                <h1 className='text-2xl font-medium text-slate-900 mt-3'>{user.username}</h1>
//                <div className='flex flex-row gap-2'>
//                <p className='text-xl text-black font-medium'>{user._id}</p>
//                <FaCopy size={"1.5rem"} className="text-black cursor-pointer hover:text-slate-600" onClick={()=>copyIdToClipboard(user._id)}/>
//                </div>
//                <h1 className='text-3xl text-black font-semibold py-4 mt-24'>User Details</h1>
//                <p className='text-xl text-black font-medium'>Name :- {user.firstName} {user.lastName}</p>
//                <p className='text-xl text-black font-medium'>Email :- {user.email}</p>
//                <p className='text-xl text-black font-medium'>Role :- {user.role}</p>
//                <p className='text-xl text-black font-medium'>Phone no. :- {user.personalMobile}</p>
//                <p className='text-xl text-black font-medium'>Designation :- {user.designation}</p>
//                </>

//              ): ""
//             ))
//         }
//       </div>
//     </div>
//   </>
//   )
// }

// export default UserProfilePopUps



import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { CgProfile } from 'react-icons/cg';
import { useNavigate } from 'react-router-dom';
import { allUsersRoute } from '../utilis/APIRoutes';
import { RxCross2 } from "react-icons/rx";
import { FaCopy } from 'react-icons/fa';

const UserProfilePopUps = ({ openProfile, userId, CloseProfile }) => {
    const navigate = useNavigate();
    const [AllUsers, setAllUsers] = useState([]);
    const [currentUser, setCurrentUser] = useState(undefined);

    const copyIdToClipboard = (id) => {
        navigator.clipboard.writeText(id);
        alert("User ID copied to clipboard");
    };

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
        const fetchContacts = async () => {
            if (currentUser) {
                try {
                    const response = await axios.get(`${allUsersRoute}/${currentUser}`);
                    setAllUsers(response.data.users);
                } catch (error) {
                    console.error("Error fetching contacts:", error);
                }
            }
        };
        fetchContacts();
    }, [currentUser]);

    return (
        <>
            {/* Background overlay */}
            <div
                className={`fixed inset-0 z-40 transition-all duration-300 ${openProfile ? 'backdrop-blur-sm' : ''}`}
            ></div>

            {/* Centered popup */}
            <div className={`fixed inset-0 flex justify-center items-center z-50 ${openProfile ? 'block' : 'hidden'}`}>
                <div className="relative h-[90%] w-[90%] max-w-lg bg-[#202731] p-6 rounded-lg shadow-lg overflow-hidden">
                    {/* Close button */}
                    <RxCross2
                        size={"1.5rem"}
                        onClick={CloseProfile}
                        className="absolute text-white top-4 right-4 cursor-pointer bg-[#374151] hover:bg-greenAccent rounded-full"
                    />
                    
                    <div className="overflow-y-auto max-h-[80vh]">
                        {AllUsers?.map((user, index) => (
                            user._id === userId ? (
                                <div key={index} className="text-center">
                                    {/* User profile picture */}
                                    {user.profilePicture ? (
                                        <img
                                            src={user.profilePicture}
                                            alt="profile"
                                            className="h-28 w-28 rounded-full shadow-md border-4 border-greenAccent mx-auto"
                                        />
                                    ) : (
                                        <CgProfile
                                            size={"8rem"}
                                            className="text-slate-500 flex justify-center items-center mx-auto"
                                        />
                                    )}

                                    {/* Username */}
                                    <h1 className="text-xl font-bold text-gray-200 mt-4">{user.username}</h1>

                                    {/* User ID with copy functionality */}
                                    <div className="flex justify-center items-center gap-2 mt-2">
                                        <p className="text-sm text-gray-400 font-medium">{user._id}</p>
                                        <FaCopy
                                            size={"1rem"}
                                            className="text-greenAccent cursor-pointer hover:text-white"
                                            onClick={() => copyIdToClipboard(user._id)}
                                        />
                                    </div>

                                    {/* User Details Section */}
                                    <h2 className="text-lg font-semibold text-greenAccent mt-6 mb-4">User Details</h2>
                                    <div className="text-left space-y-2 text-white text-sm">
                                        <p>Name: <span className="font-medium">{user.firstName} {user.lastName}</span></p>
                                        <p>Email: <span className="font-medium">{user.email}</span></p>
                                        <p>Role: <span className="font-medium">{user.role}</span></p>
                                        <p>Phone: <span className="font-medium">{user.personalMobile}</span></p>
                                        <p>Designation: <span className="font-medium">{user.designation}</span></p>
                                    </div>
                                </div>
                            ) : null
                        ))}
                    </div>
                </div>
            </div>
        </>
    );
};

export default UserProfilePopUps;
