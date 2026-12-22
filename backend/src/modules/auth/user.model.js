import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    // unique creates a DB index, so two users can never share an email,
    // even if two signups arrive at the same moment.
    email: { 
      type: String, 
      required: true, 
      unique: true, 
      lowercase: true, 
      trim: true 
    },
    passwordHash: { 
      type: String, 
      required: true 
    }, // never the plain password
    name: { 
      type: String, 
      required: true, 
      trim: true, 
      maxlength: 50 
    },
    role: { 
      type: String, 
      enum: ['fan', 'admin'], 
      default: 'fan' 
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const User = mongoose.model('User', userSchema);
