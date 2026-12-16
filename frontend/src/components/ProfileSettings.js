import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Pencil } from 'lucide-react';
import ProfileEditForm from './ProfileEditForm';
import axios from 'axios';
import { fetchingCurrentUserDetails } from '../utilis/APIRoutes';
import { getStoredUser } from '../utilis/authStorage';
import { Avatar, IconButton } from './ui';

const ProfileSettings = ({ openProfileSettings, closeProfileSettings, onClose, currentUser }) => {
  const navigate = useNavigate();
  const [editProfile, setEditProfile] = useState(false);
  const [userDetails, setUserDetails] = useState();

  const effectiveUserId = currentUser || getStoredUser();

  useEffect(() => {
    const fetchData = async () => {
      if (!effectiveUserId) return;
      try {
        const response = await axios.get(`${fetchingCurrentUserDetails}/${effectiveUserId}`);
        setUserDetails(response.data.user);
      } catch (error) {
        //console to get the error
      }
    };
    fetchData();
  }, [effectiveUserId]);

  if (openProfileSettings === false || onClose) {
    return null;
  }

  const handleBack = () => {
    if (closeProfileSettings) {
      closeProfileSettings();
    } else {
      navigate('/');
    }
  };

  return (
    <div className="rq-app fixed inset-0 z-[1200] h-screen overflow-y-auto rq-scroll bg-rq-panel px-4 py-8">
      <div className="mx-auto max-w-3xl rounded-2xl border border-rq-line bg-rq-elevated p-6 shadow-xl rq-fade-in">
        <div className="flex items-center justify-between pb-4 border-b border-rq-line">
          <div className="flex items-center gap-3">
            <IconButton icon={ArrowLeft} label="Back" onClick={handleBack} />
            <h1 className="text-lg font-semibold text-rq-text">Profile Settings</h1>
          </div>
          {!editProfile && (
            <button
              type="button"
              onClick={() => setEditProfile(true)}
              className="inline-flex items-center gap-2 bg-rq-accent text-white rounded-lg px-4 py-2 text-sm font-medium hover:opacity-90 transition"
            >
              <Pencil size={15} />
              <span>Edit Profile</span>
            </button>
          )}
        </div>

        {editProfile ? (
          <ProfileEditForm
            currentUser={effectiveUserId}
            userDetails={userDetails}
            onCancel={() => setEditProfile(false)}
          />
        ) : (
          <div className="mt-6 space-y-6">
            <div className="flex items-center gap-4">
              <Avatar
                src={userDetails?.profilePicture}
                name={userDetails?.username || ''}
                size={72}
              />
              <div>
                <h2 className="text-xl font-semibold text-rq-text">
                  {userDetails?.username}
                </h2>
                <p className="text-sm text-rq-muted">{userDetails?.email}</p>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-rq-muted mb-2">
                Contact
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-rq-line bg-rq-panel p-4 text-sm">
                <div>
                  <span className="text-xs text-rq-muted">First Name</span>
                  <p className="font-medium text-rq-text">{userDetails?.firstName || '-'}</p>
                </div>
                <div>
                  <span className="text-xs text-rq-muted">Last Name</span>
                  <p className="font-medium text-rq-text">{userDetails?.lastName || '-'}</p>
                </div>
                <div>
                  <span className="text-xs text-rq-muted">Email</span>
                  <p className="font-medium text-rq-text">{userDetails?.email || '-'}</p>
                </div>
                <div>
                  <span className="text-xs text-rq-muted">Personal Mobile</span>
                  <p className="font-medium text-rq-text">{userDetails?.personalMobile || '-'}</p>
                </div>
                <div>
                  <span className="text-xs text-rq-muted">Work Phone</span>
                  <p className="font-medium text-rq-text">{userDetails?.workPhone || '-'}</p>
                </div>
                <div>
                  <span className="text-xs text-rq-muted">Extension</span>
                  <p className="font-medium text-rq-text">{userDetails?.extension || '-'}</p>
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-rq-muted mb-2">
                Work
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-rq-line bg-rq-panel p-4 text-sm">
                <div>
                  <span className="text-xs text-rq-muted">Designation</span>
                  <p className="font-medium text-rq-text">{userDetails?.designation || '-'}</p>
                </div>
                <div>
                  <span className="text-xs text-rq-muted">Department</span>
                  <p className="font-medium text-rq-text">{userDetails?.department || '-'}</p>
                </div>
                <div>
                  <span className="text-xs text-rq-muted">Reporting To</span>
                  <p className="font-medium text-rq-text">{userDetails?.ReportingTo || '-'}</p>
                </div>
                <div>
                  <span className="text-xs text-rq-muted">Employee Id</span>
                  <p className="font-medium text-rq-text">{userDetails?.employeeId || '-'}</p>
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-rq-muted mb-2">
                Geo Location &amp; Additional
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-rq-line bg-rq-panel p-4 text-sm">
                <div>
                  <span className="text-xs text-rq-muted">Country</span>
                  <p className="font-medium text-rq-text">India</p>
                </div>
                <div>
                  <span className="text-xs text-rq-muted">Time Zone</span>
                  <p className="font-medium text-rq-text">Asia/Kolkata</p>
                </div>
                <div>
                  <span className="text-xs text-rq-muted">Language</span>
                  <p className="font-medium text-rq-text">English</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ProfileSettings;
