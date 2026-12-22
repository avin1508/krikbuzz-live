import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { fetchChat, postChat } from '../api/chat.js';
import { messageReceived } from './matchSlice.js';

const MAX_MESSAGES = 100;

export const loadChat = createAsyncThunk('chat/load', async (matchId, { rejectWithValue }) => {
  try {
    return await fetchChat(matchId);
  } catch (err) {
    return rejectWithValue(err.message);
  }
});

export const sendChat = createAsyncThunk('chat/send', async ({ matchId, text }, { getState, rejectWithValue }) => {
  try {
    return await postChat(matchId, getState().auth.user, text);
  } catch (err) {
    // Keep the HTTP status: 429 (too fast) and 422 (blocked) look different in the UI.
    return rejectWithValue({ status: err.status, message: err.message, retryAfter: err.retryAfter });
  }
});

function addUnique(state, message) {
  if (state.messages.some((m) => m.id === message.id)) return; // WS echo of our own message
  state.messages.push(message);
  if (state.messages.length > MAX_MESSAGES) state.messages.shift();
}

const chatSlice = createSlice({
  name: 'chat',
  initialState: {
    messages: [], // oldest first
    status: 'idle', // idle | loading | success | error
    sending: false,
    sendError: null, // { status, message, retryAfter }
  },
  reducers: {
    clearSendError(state) {
      state.sendError = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadChat.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(loadChat.fulfilled, (state, action) => {
        state.status = 'success';
        state.messages = action.payload.messages;
      })
      .addCase(loadChat.rejected, (state) => {
        state.status = 'error';
      })

      .addCase(sendChat.pending, (state) => {
        state.sending = true;
        state.sendError = null;
      })
      .addCase(sendChat.fulfilled, (state, action) => {
        state.sending = false;
        addUnique(state, action.payload.message);
      })
      .addCase(sendChat.rejected, (state, action) => {
        state.sending = false;
        state.sendError = action.payload;
      })

      // Other fans' messages arrive over the WebSocket.
      .addCase(messageReceived, (state, action) => {
        if (action.payload.type === 'chat') addUnique(state, action.payload.message);
      });
  },
});

export const { clearSendError } = chatSlice.actions;
export default chatSlice.reducer;
