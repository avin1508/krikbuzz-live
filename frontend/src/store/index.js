import { configureStore } from '@reduxjs/toolkit';
import authReducer, { saveSession } from './authSlice.js';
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

// Keep localStorage in sync whenever the logged-in user changes.
let lastToken = store.getState().auth.token;
store.subscribe(() => {
  const { user, token } = store.getState().auth;
  if (token !== lastToken) {
    lastToken = token;
    saveSession({ user, token });
  }
});
