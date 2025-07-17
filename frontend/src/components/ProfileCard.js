import React, {useState} from 'react';
import { CgProfile } from "react-icons/cg";
import { FaCopy } from 'react-icons/fa';
import { RxCross2 } from "react-icons/rx";

const copyIdToClipboard = (email) => {
    navigator.clipboard.writeText(email)
    alert("userId copied to clipboard")
  } 

const ProfileCard = ({currentSelected, topBar}) => {
    
    const[profileBar, setProfileBar] = useState(topBar)
    
  return (
    <div>
        {
            currentSelected && profileBar && 
                <div className='md:w-[25rem] xs:w-[20rem] h-screen m-0 p-0 rounded-lg flex flex-col gap-0 ml-4'>
                    <div className='h-1/3 m-0 bg-gradient-to-b from-slate-400 to-slate-200'>
                     
                      <RxCross2 onClick={()=>setProfileBar(!topBar)} size={"1.5rem"} className='absolute top-0 right-0 mx-2 my-2 cursor-pointer text-gray-950 bg-slate-500 rounded-full shadow-md'/>
                      {
                          currentSelected?.profilePicture ? (
                            <img src={currentSelected?.profilePicture} alt='ProfilePicture' className='w-40 h-40 rounded-full m-2'/>    
                        ) : (
                          <div>
                          <CgProfile className='text-gray-200 w-44 h-44' />
                       </div>
                      )
                      }
                        <h1 className='text-black ml-2 mt-2 text-4xl font-medium'>{currentSelected.username}</h1>
                        <div className='flex flex-row gap-1'>
                        <h2 className='text-black ml-2 text-2xl'>{currentSelected.email}</h2>
                        <span><FaCopy 
                              size={"1rem"} 
                              className="text-slate-400 cursor-pointer mt-2 hover:text-slate-600" 
                              onClick={()=>copyIdToClipboard(currentSelected.email)} 
                          /></span>
                        </div>
                    </div>

                    <div className='h-1/3 bg-slate-200'>
                      <h1 className='text-black m-2 font-medium text-2xl'>Contact</h1>
                      <p className='text-slate-500 ml-2 text-xl'>Display Name: {currentSelected.username}</p>
                      <p className='text-slate-500 ml-2 text-xl'>Email: {currentSelected.email}</p>
                      <p className='text-slate-500 ml-2 text-xl'>Personal Mobile:{currentSelected.phone ? <span>{currentSelected.phone}</span> : " -- "}</p>
                    </div>

                    <hr/>

                    <div className='h-1/3 bg-slate-200'>
                      <h1 className='text-black m-2 font-medium text-2xl'>Geo Location</h1>
                      <p className='text-slate-500 ml-2 text-xl'>Country: India</p>
                    </div>
                </div>
            }  
    </div>
  )
}

export default ProfileCard