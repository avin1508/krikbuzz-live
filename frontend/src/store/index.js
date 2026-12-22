import { configureStore } from '@reduxjs/toolkit';
import authReducer, { saveSession, restoreSession } from './authSlice.js';
import { setAuthToken } from '../api/http.js';
import matchReducer from './matchSlice.js';
import predictionsReducer from './predictionsSlice.js';
import chatReducer from './chatSlice.js';
import askReducer from './askSlice.js';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    match: matchReducer,
    predictions: predictionsReducer,
    chat: chatReducer,
    ask: askReducer,
  },
});

// Whenever the logged-in user changes: save it to localStorage and give the token
// to the API layer, so every request carries "Authorization: Bearer <token>".
let lastToken = store.getState().auth.token;
setAuthToken(lastToken);

store.subscribe(() => {
  const { user, token } = store.getState().auth;
  if (token !== lastToken) {
    lastToken = token;
    setAuthToken(token);
    saveSession({ user, token });
  }
});

// Check a token saved from an earlier visit is still valid.
store.dispatch(restoreSession());
