import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Search as SearchIcon } from "lucide-react";
import axios from "axios";
import { allUsersRoute } from "../utilis/APIRoutes";
import { Avatar, Spinner } from "./ui";

const Search = ({ contacts, changeChat, currentUser }) => {
    const [search, setSearch] = useState('');
    const [topBar, setTopBar] = useState(false);
    const [remoteResults, setRemoteResults] = useState(null);
    const [searching, setSearching] = useState(false);
    const searchRef = useRef(null);
    const abortRef = useRef(null);

    useEffect(() => {
      const trimmed = search.trim();
      if (!trimmed) {
        setTopBar(false);
        setRemoteResults(null);
        setSearching(false);
        if (abortRef.current) abortRef.current.abort();
        return;
      }

      setTopBar(true);
      if (!currentUser) return;

      const timer = setTimeout(async () => {
        if (abortRef.current) {
          abortRef.current.abort();
        }
        const controller = new AbortController();
        abortRef.current = controller;
        setSearching(true);

        try {
          const res = await axios.get(`${allUsersRoute}/${currentUser}`, {
            params: { search: trimmed, limit: 20 },
            signal: controller.signal,
          });
          if (!controller.signal.aborted && Array.isArray(res.data?.users)) {
            setRemoteResults(res.data.users);
          }
        } catch (err) {
          if (err?.name !== "CanceledError" && err?.code !== "ERR_CANCELED") {
            setRemoteResults(null);
          }
        } finally {
          if (!controller.signal.aborted) {
            setSearching(false);
          }
        }
      }, 280);

      return () => {
        clearTimeout(timer);
      };
    }, [search, currentUser]);

    useEffect(() => {
      const handleClickOutside = (event) => {
        if (searchRef.current && !searchRef.current.contains(event.target)) {
          setTopBar(false);
        }
      };
      const handleKeyDown = (event) => {
        if (event.key === 'Escape') {
          setTopBar(false);
        }
      };
      document.addEventListener('mousedown', handleClickOutside);
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        document.removeEventListener('mousedown', handleClickOutside);
        window.removeEventListener('keydown', handleKeyDown);
        if (abortRef.current) abortRef.current.abort();
      };
    }, []);

    const handleSearchChange = (event) => {
        setSearch(event.target.value);
    };

    const localFiltered = useMemo(() => {
      const q = search.trim().toLowerCase();
      if (!q) return [];
      return (contacts?.users || []).filter((user) =>
        (user.username || "").toLowerCase().includes(q) ||
        (user.email || "").toLowerCase().includes(q)
      );
    }, [contacts?.users, search]);

    const filteredContacts = remoteResults !== null ? remoteResults : localFiltered;

    const handleSelectUser = (user) => {
      const matched =
        contacts.users?.find(
          (c) =>
            (user?._id && c._id === user._id) ||
            (user?.username && c.username === user.username) ||
            (user?.email && c.email === user.email)
        ) || user;
      changeChat?.(matched);
      setSearch('');
      setRemoteResults(null);
      setTopBar(false);
    };

    return (
      <div className='relative w-full' ref={searchRef}>
          <div className='relative flex items-center'>
              <SearchIcon size={16} className='absolute left-3 text-rq-faint pointer-events-none' />
              <input
                  type="text"
                  name="search"
                  value={search}
                  onChange={handleSearchChange}
                  placeholder='Search'
                  className='w-full h-9 pl-9 pr-8 rounded-lg bg-rq-elevated border border-rq-line text-sm text-rq-text placeholder:text-rq-faint focus:outline-none focus:border-rq-accent transition'
              />
              {searching && (
                <div className='absolute right-2.5 flex items-center'>
                  <Spinner size={14} />
                </div>
              )}
          </div>
          {topBar && search && (
              <div className='absolute left-0 right-0 top-full mt-2 z-50 bg-rq-elevated border border-rq-line rounded-xl shadow-xl max-h-80 overflow-y-auto rq-scroll p-1 rq-fade-in'>
                  <div className='text-xs uppercase tracking-wide text-rq-muted px-3 py-2 flex items-center justify-between'>
                    <span>Results</span>
                    {searching && <span className='text-[10px] text-rq-faint normal-case'>Searching...</span>}
                  </div>
                  {!filteredContacts || filteredContacts.length === 0 ? (
                      <div className='px-3 py-4 text-center text-sm text-rq-muted'>
                          {searching ? "Searching users..." : "No users found"}
                      </div>
                  ) : (
                      <div className='flex flex-col gap-0.5'>
                          {filteredContacts.map((user, i) => (
                              <button
                                  type="button"
                                  key={user._id || i}
                                  onClick={() => handleSelectUser(user)}
                                  className='w-full text-left rounded-lg hover:bg-rq-hover px-3 py-2 flex items-center gap-3 transition'
                              >
                                  <Avatar src={user.profilePicture} name={user.username || ""} size={36} />
                                  <div className='flex flex-col min-w-0 flex-1'>
                                      <span className='text-sm text-rq-text font-medium truncate'>{user.username}</span>
                                      <span className='text-xs text-rq-muted truncate'>{user.email}</span>
                                  </div>
                              </button>
                          ))}
                      </div>
                  )}
              </div>
          )}
      </div>
  );
};

export default Search;
