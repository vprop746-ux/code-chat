import mongoose from 'mongoose';

const MessageSchema = new mongoose.Schema(
  {
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    isAdmin: {
      type: Boolean,
      default: false,
      required: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    versionKey: false,
  }
);

// Compound index for cursor-based pagination (descending by createdAt, _id)
MessageSchema.index({ createdAt: -1, _id: -1 });

const Message = mongoose.models.Message || mongoose.model('Message', MessageSchema);

export default Message;

