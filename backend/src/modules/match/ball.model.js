import mongoose from 'mongoose';

// Wide or no-ball. null on a normal delivery.
const extrasSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['wide', 'noball'],
      required: true,
    },
    runs: {
      type: Number,
      required: true,
    },
  },
  { _id: false },
);

// null when nobody is out.
const wicketSchema = new mongoose.Schema(
  {
    kind: {
      type: String,
      required: true,
    },
    playerOut: {
      type: String,
      required: true,
    },
  },
  { _id: false },
);

// The team score right AFTER this ball.
const scoreSchema = new mongoose.Schema(
  {
    runs: {
      type: Number,
      required: true,
    },
    wickets: {
      type: Number,
      required: true,
    },
    legalBalls: {
      type: Number,
      required: true,
    },
  },
  { _id: false },
);

// One delivery. This collection is the single source of truth for the match:
// the scoreboard, replay and "Ask the match" are all built from these documents.
const ballSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
    },
    // Increases by 1 for every ball and never resets, even when a new match starts.
    seq: {
      type: Number,
      required: true,
    },
    // Which match in the endless loop (1, 2, 3...).
    matchNumber: {
      type: Number,
      required: true,
    },
    innings: {
      type: Number,
      enum: [1, 2],
      required: true,
    },
    // 0-based: the first over is 0. The UI shows it as "Over 1".
    over: {
      type: Number,
      required: true,
    },
    battingTeam: {
      type: String,
      required: true,
    },
    batter: {
      type: String,
      required: true,
    },
    nonStriker: {
      type: String,
      required: true,
    },
    bowler: {
      type: String,
      required: true,
    },
    // Runs off the bat only. Extras are counted separately below.
    runs: {
      type: Number,
      min: 0,
      max: 6,
      default: 0,
    },
    extras: {
      type: extrasSchema,
      default: null,
    },
    // false for wides and no-balls: they don't count towards the over.
    legal: {
      type: Boolean,
      required: true,
    },
    wicket: {
      type: wicketSchema,
      default: null,
    },
    score: {
      type: scoreSchema,
      required: true,
    },
    endOfInnings: {
      type: Boolean,
      default: false,
    },
    // Set only on the last ball of a match, e.g. "Chennai Cyclones won by 4 wickets".
    result: {
      type: String,
      default: null,
    },
    // Filled in later by the AI, so the ball never waits for it.
    commentary: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    // When sent as JSON, hide Mongo's internal fields (_id, __v).
    toJSON: {
      versionKey: false,
      transform: (doc, ret) => {
        delete ret._id;
        return ret;
      },
    },
  },
);

// No two balls of a match can share a seq: the database itself refuses a duplicate.
// The same index makes "every ball after seq X" (replay) fast.
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

// Rebuilding the current innings' scoreboard reads only that innings' balls, in seq order.
// seq at the end means the index already returns them sorted (no in-memory sort).
ballSchema.index({ matchId: 1, matchNumber: 1, innings: 1, seq: 1 });

export const Ball = mongoose.model('Ball', ballSchema);
