import mongoose from 'mongoose';

// One team and its 11 players in batting order.
const teamSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    players: {
      type: [String],
      required: true,
    },
  },
  { _id: false },
);

// The match "settings". Live state (score, overs, who is batting) is NOT stored here:
// it is rebuilt from the balls collection, so there is only one source of truth.
const matchSchema = new mongoose.Schema(
  {
    // Our own readable id, e.g. "demo", instead of a random ObjectId.
    _id: {
      type: String,
    },
    title: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['live', 'finished'],
      default: 'live',
    },
    teams: {
      type: [teamSchema],
      required: true,
    },
    oversPerInnings: {
      type: Number,
      default: 20,
    },
    // How often the simulator bowls a ball. The admin can change it with /simulate.
    simSpeedMs: {
      type: Number,
      default: 3000,
    },
  },
  { timestamps: true },
);

export const Match = mongoose.model('Match', matchSchema);
