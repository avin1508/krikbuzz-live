import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { submitPrediction, fetchLeaderboard } from '../api/predictions.js';
import { messageReceived } from './matchSlice.js';
import { logout } from './authSlice.js';
import { overKey, predictionPoints } from '../utils/cricket.js';

export const makePrediction = createAsyncThunk(
  'predictions/make',
  async ({ matchId, innings, over, bucket }, { getState, rejectWithValue }) => {
    try {
      const { user } = getState().auth;
      return await submitPrediction(matchId, user, { innings, over, bucket });
    } catch (err) {
      return rejectWithValue(err.message);
    }
  },
);

export const loadLeaderboard = createAsyncThunk('predictions/leaderboard', async (matchId, { rejectWithValue }) => {
  try {
    return await fetchLeaderboard(matchId);
  } catch (err) {
    return rejectWithValue(err.message);
  }
});

const predictionsSlice = createSlice({
  name: 'predictions',
  initialState: {
    // My predictions by over key: { matchNumber, innings, over, bucket, status, runs, points }
    // status: submitted -> locked (over started) -> scored (over finished)
    mine: {},
    submitting: false,
    submitError: null,
    leaderboard: [],
    leaderboardStatus: 'idle', // idle | loading | success | error
  },
  reducers: {
    clearSubmitError(state) {
      state.submitError = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(makePrediction.pending, (state) => {
        state.submitting = true;
        state.submitError = null;
      })
      .addCase(makePrediction.fulfilled, (state, action) => {
        const p = action.payload.prediction;
        state.submitting = false;
        state.mine[overKey(p)] = { ...p, status: 'submitted', runs: null, points: null };
      })
      .addCase(makePrediction.rejected, (state, action) => {
        state.submitting = false;
        state.submitError = action.payload;
      })

      .addCase(loadLeaderboard.pending, (state) => {
        state.leaderboardStatus = 'loading';
      })
      .addCase(loadLeaderboard.fulfilled, (state, action) => {
        state.leaderboardStatus = 'success';
        state.leaderboard = action.payload.leaderboard;
      })
      .addCase(loadLeaderboard.rejected, (state) => {
        state.leaderboardStatus = 'error';
      })

      // Live updates from the WebSocket.
      .addCase(messageReceived, (state, action) => {
        const msg = action.payload;
        if (msg.type === 'ball') {
          // First ball of an over I predicted -> it is now locked.
          const mine = state.mine[overKey(msg)];
          if (mine?.status === 'submitted') mine.status = 'locked';
        }
        if (msg.type === 'over_scored') {
          const mine = state.mine[overKey(msg)];
          if (mine) {
            mine.status = 'scored';
            mine.runs = msg.runs;
            mine.points = predictionPoints(mine.bucket, msg.runs);
          }
        }
        if (msg.type === 'leaderboard') {
          state.leaderboard = msg.leaderboard;
          state.leaderboardStatus = 'success';
        }
      })

      .addCase(logout, (state) => {
        state.mine = {};
      });
  },
});

export const { clearSubmitError } = predictionsSlice.actions;
export default predictionsSlice.reducer;
