import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { fetchMatch } from '../api/matches.js';

const FEED_LIMIT = 60; // keep the latest 60 balls in memory

// Loads one match: info, scoreboard snapshot, recent balls and innings summaries.
export const loadMatch = createAsyncThunk('match/load', async (id, { rejectWithValue }) => {
  try {
    return await fetchMatch(id);
  } catch (err) {
    return rejectWithValue({ status: err.status || 500, message: err.message });
  }
});

const matchSlice = createSlice({
  name: 'match',
  initialState: {
    status: 'idle', // idle | loading | success | notFound | error
    error: null,
    match: null,
    scoreboard: null,
    balls: [], // oldest first
    lastSeq: 0, // highest seq we have; sent as `since` when reconnecting
    summaries: [], // AI innings summaries, newest first
    connection: 'idle', // idle | connecting | live | reconnecting
    wasDisconnected: false,
    notice: null, // { text, id } short message like "caught up 3 balls"
  },
  reducers: {
    connectionChanged(state, action) {
      state.connection = action.payload;
      if (action.payload === 'reconnecting') state.wasDisconnected = true;
    },

    // Every WebSocket message goes through here.
    messageReceived(state, action) {
      const msg = action.payload;

      if (msg.type === 'hello') {
        // The server tells us its latest seq, so we know how many balls we missed.
        const missed = msg.latestSeq - state.lastSeq;
        if (state.wasDisconnected) {
          state.notice = {
            id: (state.notice?.id || 0) + 1,
            text:
              missed > 0
                ? `Back online · caught up ${missed} missed ball${missed === 1 ? '' : 's'}`
                : 'Back online · nothing missed',
          };
          state.wasDisconnected = false;
        }
      }

      if (msg.type === 'ball') {
        // Ignore duplicates or old balls: seq only ever goes up.
        if (msg.seq <= state.lastSeq) return;
        const { type, scoreboard, ...ball } = msg;
        state.balls.push(ball);
        if (state.balls.length > FEED_LIMIT) state.balls.shift();
        state.lastSeq = msg.seq;
        if (scoreboard) state.scoreboard = scoreboard;
      }

      // Sent after a replay: the scoreboard as of the last replayed ball
      // (replayed balls don't carry one; live balls do).
      if (msg.type === 'scoreboard' && msg.seq >= state.lastSeq) {
        state.scoreboard = msg.scoreboard;
      }

      if (msg.type === 'commentary') {
        const ball = state.balls.find((b) => b.seq === msg.seq);
        if (ball) ball.commentary = msg.text;
      }

      if (msg.type === 'innings_summary') {
        const { type, ...summary } = msg;
        state.summaries.unshift(summary);
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadMatch.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(loadMatch.fulfilled, (state, action) => {
        const { match, scoreboard, balls, summaries } = action.payload;
        state.status = 'success';
        state.match = match;
        state.scoreboard = scoreboard;
        state.balls = balls;
        state.lastSeq = balls.length ? balls[balls.length - 1].seq : 0;
        state.summaries = summaries || [];
        state.notice = null;
        state.wasDisconnected = false;
      })
      .addCase(loadMatch.rejected, (state, action) => {
        state.status = action.payload?.status === 404 ? 'notFound' : 'error';
        state.error = action.payload?.message || 'Could not load the match.';
      });
  },
});

export const { connectionChanged, messageReceived } = matchSlice.actions;
export default matchSlice.reducer;
