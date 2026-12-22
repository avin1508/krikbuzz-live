import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { askMatch } from '../api/ask.js';

export const askQuestion = createAsyncThunk('ask/question', async ({ matchId, question }, { rejectWithValue }) => {
  try {
    return await askMatch(matchId, question);
  } catch (err) {
    return rejectWithValue(err.message);
  }
});

const askSlice = createSlice({
  name: 'ask',
  initialState: {
    // Newest first: { id, question, status: loading | done | error, answer, refused, error }
    history: [],
  },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(askQuestion.pending, (state, action) => {
        state.history.unshift({
          id: action.meta.requestId,
          question: action.meta.arg.question,
          status: 'loading',
          answer: null,
          refused: false,
          error: null,
        });
      })
      .addCase(askQuestion.fulfilled, (state, action) => {
        const item = state.history.find((h) => h.id === action.meta.requestId);
        if (!item) return;
        item.status = 'done';
        item.answer = action.payload.answer;
        item.refused = Boolean(action.payload.refused);
      })
      .addCase(askQuestion.rejected, (state, action) => {
        const item = state.history.find((h) => h.id === action.meta.requestId);
        if (!item) return;
        item.status = 'error';
        item.error = action.payload || 'Could not get an answer. Please try again.';
      });
  },
});

export default askSlice.reducer;
