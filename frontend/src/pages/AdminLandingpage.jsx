import React, {useState, useEffect} from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { logoutRoute } from '../utilis/APIRoutes';
import ErrorRoute from './ErrorRoute';
import { fetchingCurrentUserDetails } from '../utilis/APIRoutes';
import GetAllUsers from '../pages/GetAllUsers';
import Register from "../pages/Register";
import ChatHistory from './ChatHistory';


const Admin = () => {

  const [role, setRole] = useState(undefined);
  const [currentUser, setCurrentUser] = useState(undefined);
  const [loading, setLoading] = useState(true);
  const [showAllUsers, SetShowAllUsers] = useState(true);
  const [createUser, SetCreateUser] = useState(false);
  const [showChatHistory, setShowChatHistory ] = useState(false);
  const [activeItem, setActiveItem] = useState("users")
  const [showSidebar, setShowSidebar] = useState(false)
  
  
  const navigate = useNavigate()

  useEffect(() => {
    const fetchCurrentUser = async () => {
      const storedUser = localStorage.getItem("chat-app-user");
      if (!storedUser) {
        navigate("/login");
      } else {
        const user = JSON.parse(storedUser);
        setCurrentUser(user);
        
        // Fetch user details after setting currentUser
        try {
          const response = await axios.get(`${fetchingCurrentUserDetails}/${user}`);
          setRole(response.data.user.role);
          setLoading(false)
        } catch (error) {
          console.log("error", error);
          setLoading(false)
        }
      }
    };
    fetchCurrentUser();
  }, [navigate]);

  const handleCreateUser = () =>{
    setActiveItem("createUser")
    SetCreateUser(true)
    SetShowAllUsers(false)
    setShowChatHistory(false)
  }
  const handleListUsers = () =>{
    setActiveItem("users")
    SetShowAllUsers(true)
    SetCreateUser(false)
    setShowChatHistory(false)
  }

  const handleGetChatHistory = () => {
    setActiveItem("chatHistory")
    setShowChatHistory(true)
    SetCreateUser(false)
    SetShowAllUsers(false)
  }
  const handleChat = () =>{
    setActiveItem("chat")
    navigate("/")
  }

  const handleLogout = async () => {
    const id = await JSON.parse(
      localStorage.getItem("chat-app-user")
    )._id;
    const data = await axios.get(`${logoutRoute}/${id}`);
    if (data.status === 200) {
      localStorage.clear();
      navigate("/login");
    }
  }
  if (loading) {
    return (
      <div className="relative flex min-h-screen items-center justify-center">
        <svg className="motion-reduce:hidden animate-spin h-10 w-10 text-greenAccent" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8h8a8 8 0 01-8 8v-8H4z"></path>
        </svg> 
        <span className="ml-4 text-xl text-greenAccent">Loading...</span>
      </div>
    );
  }

  const toggleSidebar = () => {
    setShowSidebar(!showSidebar);
  };
 
  return (
    <>
      {role === "admin" ? (
          <div className='font-sans flex min-h-screen relative'>
            <button data-drawer-target="sidebar-multi-level-sidebar" data-drawer-toggle="sidebar-multi-level-sidebar" onClick={toggleSidebar} aria-controls="sidebar-multi-level-sidebar" type="button" className={`${showSidebar ? "hidden" : "block"} inline-flex items-center p-2 mt-2 ms-3 text-sm text-gray-500 rounded-lg lg:hidden hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-gray-200 dark:text-gray-400 dark:hover:bg-gray-700 dark:focus:ring-gray-600 fixed top-2 left-2 z-50`}>
                  <span class="sr-only">Open sidebar</span>
                  <svg class="w-6 h-6" aria-hidden="true" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
                  <path clip-rule="evenodd" fill-rule="evenodd" d="M2 4.75A.75.75 0 012.75 4h14.5a.75.75 0 010 1.5H2.75A.75.75 0 012 4.75zm0 10.5a.75.75 0 01.75-.75h7.5a.75.75 0 010 1.5h-7.5a.75.75 0 01-.75-.75zM2 10a.75.75 0 01.75-.75h14.5a.75.75 0 010 1.5H2.75A.75.75 0 012 10z"></path>
                  </svg>
            </button>

          <aside id="sidebar-multi-level-sidebar" className={`fixed top-0 left-0 z-40 lg:w-1/6 md:w-2/5 h-screen xs:w-1/2 bg-gray-50 dark:bg-gray-400 transition-transform transform ${showSidebar ? "translate-x-0" : "-translate-x-full"} lg:translate-x-0`} aria-label="Sidebar" >
          <div class="h-full px-3 py-4 overflow-y-auto bg-[#202731] text-foreground">
            
              <ul class="space-y-2 font-medium">
                <li className='flex flex-row justify-between'>
                  <svg width="300" height="50">
                      <text x="0" y="35" className="md:text-2xl lg:text-2xl xs:text-base lg:font-extrabold md:font-semibold lg:text-shadow-lg text-wrap" font-size="40" fill="white" stroke="#75abad" stroke-width="0.5">
                      Admin Dashboard
                      </text>
                  </svg>
                  <button className={`${!showSidebar ? "hidden" : "block"} top-0 left-0`} onClick={()=>setShowSidebar(false)}>
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" class="w-6 h-6">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                  </button> 
                </li>  
                <li>
                  <div className={`flex items-center gap-3 p-2 rounded-lg cursor-pointer ${activeItem === "users" ? "bg-accent text-white" : "bg-[#202731] cursor-pointer text-white hover:bg-[#2f3947]"} `}
                    onClick={()=>{handleListUsers()
                      setShowSidebar(false)
                    }}
                  >
                  <svg className="flex-shrink-0 w-5 h-5 text-gray-500 transition duration-75 " aria-hidden="true" xmlns="http://www.w3.org/2000/svg" fill="gray-500" viewBox="0 0 20 18">
                    <path d="M14 2a3.963 3.963 0 0 0-1.4.267 6.439 6.439 0 0 1-1.331 6.638A4 4 0 1 0 14 2Zm1 9h-1.264A6.957 6.957 0 0 1 15 15v2a2.97 2.97 0 0 1-.184 1H19a1 1 0 0 0 1-1v-1a5.006 5.006 0 0 0-5-5ZM6.5 9a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM8 10H5a5.006 5.006 0 0 0-5 5v2a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-2a5.006 5.006 0 0 0-5-5Z"/>
                  </svg>
                  <svg width="200" height="50">
                      <text x="0" y="35" className="flex align-center ms-3 lg:text-xl md:text-xl xs:text-lg font-semibold whitespace-nowrap" font-size="40" fill="white" stroke="#474B4F" stroke-width="0.2">
                         Users
                      </text>
                  </svg>
                  </div>
                </li>

                <li>
                  <div 
                    className={`flex items-center p-2 gap-3 rounded-lg cursor-pointer 
                    ${activeItem === "createUser" ? "bg-accent text-white" : "bg-[#202731] cursor-pointer text-white hover:bg-[#2f3947]"}`}
                    onClick={()=>{handleCreateUser()
                      setShowSidebar(false)
                    }}
                  >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="gray-500" viewBox="0 0 24 24" stroke-width="1.5" stroke="black" class="w-6 h-6">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 9A3.75 3.75 0 1112 5.25 3.75 3.75 0 0115.75 9zM18.75 18.75v-4.5m0 0h-4.5m4.5 0h4.5m-4.5 0v4.5M4.5 20.25v-1.125A3.375 3.375 0 017.875 15.75h4.876"/>
                  </svg>
                  <svg width="200" height="50">
                      <text x="0" y="35" className="flex align-center ms-3 lg:text-xl md:text-xl xs:text-lg font-semibold whitespace-nowrap" font-size="40" fill="white" stroke="#474B4F" stroke-width="0.2">
                         Create User
                      </text>
                  </svg>
                  </div>
                </li>

                <li>
                  <div 
                    className={`flex items-center p-2 gap-3 rounded-lg cursor-pointer 
                    ${activeItem === "chatHistory" ? "bg-accent text-white" : "bg-[#202731] cursor-pointer text-white hover:bg-[#2f3947]"}`}
                    onClick={()=>{handleGetChatHistory()
                      setShowSidebar(false)}
                    }
                  >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="gray-500" viewBox="0 0 24 24" stroke="black" class="w-6 h-6">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3M8 6h12a2 2 0 012 2v8a2 2 0 01-2 2h-4l-4 4v-4H8a2 2 0 01-2-2V8a2 2 0 012-2z" />
                  </svg>
                  <svg width="200" height="50">
                      <text x="0" y="35" className="flex align-center ms-3 lg:text-xl md:text-xl xs:text-lg font-semibold whitespace-nowrap" font-size="40" fill="white" stroke="#474B4F" stroke-width="0.2">
                         Chat History
                      </text>
                  </svg>
                  </div>
                </li>

                <li>
                  <div 
                    className={`flex items-center p-2 gap-3 rounded-lg cursor-pointer 
                    ${activeItem === "chat" ? "bg-accent text-white" : "bg-[#202731] cursor-pointer text-white hover:bg-[#2f3947]"}`}
                    onClick={handleChat}
                  >
                  <svg xmlns="http://www.w3.org/2000/svg"  fill="gray-500" viewBox="0 0 24 24" stroke="black" class="w-6 h-6">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 8h10M7 12h5m1 7h6a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2h3l3 3v-3z" />
                  </svg>
                  <svg width="200" height="50">
                      <text x="0" y="35" className="flex align-center ms-3 lg:text-xl md:text-xl xs:text-lg font-semibold whitespace-nowrap" font-size="40" fill="white" stroke="#474B4F" stroke-width="0.2">
                         Start Chat
                      </text>
                  </svg>
                  </div>
                </li>
        
                <li>
                  <div className ="flex items-center p-2 gap-3 text-white rounded-lg hover:bg-red-500 group cursor-pointer">
                  <svg class="flex-shrink-0 w-5 h-5 text-black transition duration-75 dark:text-black group-hover:text-black dark:group-hover:text-black" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" fill="black" viewBox="0 0 18 16">
                    <path stroke="black" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M1 8h11m0 0L8 4m4 4-4 4m4-11h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-3"/>
                  </svg>
                  {/* <span class="flex-1 ms-3 lg:text-3xl md:text-xl font-bold whitespace-nowrap" onClick={handleLogout}>Sign Out</span> */}
                  <svg width="200" height="50">
                      <text x="0" y="35" className="flex align-center ms-3 lg:text-xl md:text-xl xs:text-lg font-semibold whitespace-nowrap" onClick={handleLogout} font-size="40" fill="white" stroke="#474B4F" stroke-width="0.2">
                        Sign Out
                      </text>
                  </svg>
                  </div>
                </li>
              </ul>
          </div>
          </aside>
          {
            showAllUsers && <GetAllUsers/> || createUser && <Register/> || showChatHistory && <ChatHistory/>  
          }
          </div>
            ) : (
                <ErrorRoute />
            )}
        </>
  )
}

export default Admin
