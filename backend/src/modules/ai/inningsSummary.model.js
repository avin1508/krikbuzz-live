import mongoose from 'mongoose';

// G2: a short summary with 3 highlights, made when an innings ends.
const inningsSummarySchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
    },
    matchNumber: {
      type: Number,
      required: true,
    },
    innings: {
      type: Number,
      enum: [1, 2],
      required: true,
    },
    teamCode: {
      type: String,
      required: true,
    },
    score: {
      runs: Number,
      wickets: Number,
      legalBalls: Number,
    },
    summary: {
      type: String,
      required: true,
    },
    highlights: {
      type: [String],
      required: true,
    },
    // 'ai' or 'template' (when no AI was available), so we can be honest about it.
    source: {
      type: String,
      enum: ['ai', 'template'],
      required: true,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// One summary per innings; also how the match page finds them.
inningsSummarySchema.index({ matchId: 1, matchNumber: 1, innings: 1 }, { unique: true });

export const InningsSummary = mongoose.model('InningsSummary', inningsSummarySchema);
