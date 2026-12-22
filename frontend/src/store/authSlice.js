import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import * as authApi from '../api/auth.js';

const STORAGE_KEY = 'krikbuzz_auth';

// Restore the session after a page reload.
function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || { user: null, token: null };
  } catch {
    return { user: null, token: null };
  }
}

export function saveSession({ user, token }) {
  if (token) localStorage.setItem(STORAGE_KEY, JSON.stringify({ user, token }));
  else localStorage.removeItem(STORAGE_KEY);
}

// Async actions: they call the API and Redux tracks pending / fulfilled / rejected.
export const loginUser = createAsyncThunk('auth/login', async (credentials, { rejectWithValue }) => {
  try {
    return await authApi.login(credentials);
  } catch (err) {
    return rejectWithValue(err.message);
  }
});

export const signupUser = createAsyncThunk('auth/signup', async (details, { rejectWithValue }) => {
  try {
    return await authApi.signup(details);
  } catch (err) {
    return rejectWithValue(err.message);
  }
});

// On app start: ask the server if the saved token is still valid.
// 401 (expired or fake token) → log out. No network → keep the session for offline use.
export const restoreSession = createAsyncThunk('auth/restore', async (_, { getState, rejectWithValue }) => {
  if (!getState().auth.token) return null;
  try {
    return await authApi.fetchMe();
  } catch (err) {
    return rejectWithValue(err.status);
  }
});

const authSlice = createSlice({
  name: 'auth',
  initialState: { ...loadSession(), status: 'idle', error: null },
  reducers: {
    logout(state) {
      state.user = null;
      state.token = null;
    },
    clearAuthError(state) {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    for (const thunk of [loginUser, signupUser]) {
      builder
        .addCase(thunk.pending, (state) => {
          state.status = 'loading';
          state.error = null;
        })
        .addCase(thunk.fulfilled, (state, action) => {
          state.status = 'idle';
          state.user = action.payload.user;
          state.token = action.payload.token;
        })
        .addCase(thunk.rejected, (state, action) => {
          state.status = 'idle';
          state.error = action.payload || 'Something went wrong. Please try again.';
        });
    }

    builder
      .addCase(restoreSession.fulfilled, (state, action) => {
        if (action.payload) state.user = action.payload.user; // fresh name/role from the server
      })
      .addCase(restoreSession.rejected, (state, action) => {
        if (action.payload === 401) {
          state.user = null;
          state.token = null;
        }
      });
  },
});

export const { logout, clearAuthError } = authSlice.actions;
export default authSlice.reducer;
