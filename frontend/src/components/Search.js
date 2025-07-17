import React, { useState, useEffect } from 'react';
import { CgProfile } from "react-icons/cg";
import ProfileCard from './ProfileCard';

const Search = ({ contacts, changeChat }) => {
    const [search, setSearch] = useState('');
    const [topBar, setTopBar] = useState(true);
    
    const [currentSelected, setCurrentSelected] = useState(null);

    useEffect(() => {
      if (!search) {
          setTopBar(false);
      } else {
          setTopBar(true);
      }
    }, [search]);

    const handleSearchChange = (event) => {
        setSearch(event.target.value);
    };
    
    const filteredContacts = contacts.users?.filter(user => 
        user.username.toLowerCase().includes(search.toLowerCase())
    );
    
    const handleChangeCurrentChat = (index, contact) => {
      setCurrentSelected(index);
      changeChat(contact);
    };

    return (
      <div className='flex flex-col gap-0'>
          <div className='xs:mx-2'>
              <input
                  type="text"
                  name="search"
                  onChange={handleSearchChange}
                  placeholder='Search'
                  className='xs:w-32 sm:w-40 lg:w-80 md:w-80 xs:h-6 sm:h-8 lg:h-12  bg-gray-100 border-2 border-complementary text-greenAccent text-sm lg:px-6 rounded-full'
              />
          </div>
          {topBar && search && (
              <div className='md:w-[50rem] md:h-[50rem] xs:w-64 xs:h-[45rem] sm:w-64 sm:h-[50rem] rounded-lg absolute mt-12 ml-2 bg-[#ececec] flex flex-row xs:left-auto md:left-auto lg:right-[27.7rem]  md:right-10 overflow-y-auto'>
                  <div className='w-full'>
                      <h1 className='text-xl text-slate-800 font-bold p-2 m-2'>Results</h1>
                      {filteredContacts.length === 0 ? (
                          <div className='text-center text-lg text-gray-600 p-4'>
                              No such contacts found
                          </div>
                      ) : (
                          <div className='flex flex-col gap-2'>
                              {filteredContacts.map((user, i) => (
                                  <div key={i} className='hover:bg-[#d0d0d0] xs:w-60 xs:h-20 md:w-96 md:h-20 flex flex-row items-center py-2 px-1 cursor-pointer' 
                                      onDoubleClick={() => handleChangeCurrentChat(i, user)}
                                      onClick={() => setCurrentSelected(user)}>
                                      <span><CgProfile size={"2rem"} className='text-slate-800' /></span>
                                      <div className='flex flex-col gap-0 p-2'>
                                          <h1 className='text-2xl text-slate-800 font-bold '>{user.username}</h1>
                                          <h2 className='text-lg text-gray-500'>{user.email}</h2>
                                      </div>
                                  </div>
                              ))}
                          </div>
                      )}
                  </div>
                  {currentSelected && <ProfileCard contacts={contacts} currentSelected={currentSelected} topBar={topBar} />}
              </div>
          )}
      </div>
  );
};

export default Search;
