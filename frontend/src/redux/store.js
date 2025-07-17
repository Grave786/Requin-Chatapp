import { configureStore } from "@reduxjs/toolkit";
import currentUserReducer  from "./slice/currentUser"

export const store = configureStore({
    reducer:{
        currentUser: currentUserReducer
    }
});