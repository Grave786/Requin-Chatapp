import React, {useState, useEffect} from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Users, UserPlus, History, LogOut } from 'lucide-react';
import { logoutRoute } from '../utilis/APIRoutes';
import ErrorRoute from './ErrorRoute';
import { fetchingCurrentUserDetails } from '../utilis/APIRoutes';
import { getStoredUser, clearAuthSession } from '../utilis/authStorage';
import GetAllUsers from '../pages/GetAllUsers';
import Register from "../pages/Register";
import ChatHistory from './ChatHistory';
import { IconButton, Spinner, ThemeToggle } from '../components/ui';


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
      const storedUser = getStoredUser();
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
    try {
      const stored = getStoredUser();
      const parsed = stored ? JSON.parse(stored) : null;
      const id = parsed?._id || parsed;
      if (id) {
        await axios.get(`${logoutRoute}/${id}`).catch(() => {});
      }
    } finally {
      clearAuthSession();
      navigate("/login");
    }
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
          <header className="h-16 px-6 border-b border-rq-line bg-rq-sidebar flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <IconButton icon={ArrowLeft} label="Back to chat" onClick={handleChat} />
              <h1 className="text-lg font-semibold text-rq-text">Admin Dashboard</h1>
            </div>
            <div className="flex items-center gap-2">
              <ThemeToggle />
              <IconButton icon={LogOut} label="Sign Out" danger onClick={handleLogout} />
            </div>
          </header>

          <div className="p-6 max-w-6xl w-full mx-auto space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <button
                type="button"
                onClick={handleListUsers}
                className={`flex items-center gap-3 p-4 rounded-xl border text-left transition ${
                  activeItem === "users"
                    ? "bg-rq-accent-soft border-rq-accent text-rq-text"
                    : "bg-rq-elevated border-rq-line text-rq-muted hover:bg-rq-hover hover:text-rq-text"
                }`}
              >
                <Users size={20} className="text-rq-accent shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-rq-text">Users</p>
                  <p className="text-xs text-rq-muted">View and manage workspace users</p>
                </div>
              </button>

              <button
                type="button"
                onClick={handleCreateUser}
                className={`flex items-center gap-3 p-4 rounded-xl border text-left transition ${
                  activeItem === "createUser"
                    ? "bg-rq-accent-soft border-rq-accent text-rq-text"
                    : "bg-rq-elevated border-rq-line text-rq-muted hover:bg-rq-hover hover:text-rq-text"
                }`}
              >
                <UserPlus size={20} className="text-rq-accent shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-rq-text">Create User</p>
                  <p className="text-xs text-rq-muted">Add a new team member</p>
                </div>
              </button>

              <button
                type="button"
                onClick={handleGetChatHistory}
                className={`flex items-center gap-3 p-4 rounded-xl border text-left transition ${
                  activeItem === "chatHistory"
                    ? "bg-rq-accent-soft border-rq-accent text-rq-text"
                    : "bg-rq-elevated border-rq-line text-rq-muted hover:bg-rq-hover hover:text-rq-text"
                }`}
              >
                <History size={20} className="text-rq-accent shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-rq-text">Chat History</p>
                  <p className="text-xs text-rq-muted">Inspect single and group messages</p>
                </div>
              </button>
            </div>

            <div className="rounded-2xl border border-rq-line bg-rq-panel overflow-hidden">
              {(showAllUsers && <GetAllUsers />) ||
                (createUser && <Register />) ||
                (showChatHistory && <ChatHistory />)}
            </div>
          </div>
        </div>
      ) : (
        <ErrorRoute />
      )}
    </>
  );
}

export default Admin
