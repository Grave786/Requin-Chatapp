import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import { loginRoute } from "../../utilis/APIRoutes";

export const getCurrentUser = createAsyncThunk('getCurrentUser', async() => {
    const response = await fetch(loginRoute);
    return response.json()
})

const currentUserSlice = createSlice({
    name:'currentUser',
    initialState:{
        isLoading: false,
        data: null,
        isError: false,
    },
    extraReducers: (builder) => {
        builder.addCase(getCurrentUser.pending, (state, action) => {
            state.isLoading = true;
        })
        builder.addCase(getCurrentUser.fulfilled, (state, action) => {
            state.isLoading = false;
            state.data = action.payload;
        })
        builder.addCase(getCurrentUser.rejected, (state, action) => {
            console.log("Error", action.payload)
            state.isError = true;
        })
    }
});

export default currentUserSlice.reducer;