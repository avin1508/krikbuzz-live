import mongoose from 'mongoose';

// One chat message that passed the rate limit and moderation.
const chatMessageSchema = new mongoose.Schema(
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
    // Copied from the login token, so showing messages needs no lookup in users.
    userName: {
      type: String,
      required: true,
    },
    text: {
      type: String,
      required: true,
      maxlength: 280,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// "Latest messages of a match", newest first.
chatMessageSchema.index({ matchId: 1, createdAt: -1 });

export const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);
