import mongoose from 'mongoose';
import { BUCKETS } from './prediction.rules.js';

// One fan's guess for the runs in one over.
const predictionSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    // Copied from the login token, so the leaderboard needs no lookup in users.
    userName: {
      type: String,
      required: true,
    },
    // Which over: match in the loop, innings, and 0-based over (like balls).
    matchNumber: {
      type: Number,
      required: true,
    },
    innings: {
      type: Number,
      enum: [1, 2],
      required: true,
    },
    over: {
      type: Number,
      required: true,
    },
    bucket: {
      type: String,
      enum: BUCKETS,
      required: true,
    },
    // null until the over is finished and scored; then 10, 3 or 0.
    points: {
      type: Number,
      default: null,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// One prediction per fan per over. The database refuses a second one,
// even if two requests arrive at the same moment.
// matchId + userId first also serves the leaderboard (all predictions of a match).
predictionSchema.index({ matchId: 1, userId: 1, matchNumber: 1, innings: 1, over: 1 }, { unique: true });

// Scoring finds the unscored predictions of a finished over.
predictionSchema.index({ matchId: 1, points: 1, matchNumber: 1, innings: 1, over: 1 });

export const Prediction = mongoose.model('Prediction', predictionSchema);
