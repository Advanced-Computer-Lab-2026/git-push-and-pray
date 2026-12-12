import mongoose from 'mongoose';

/**
 * Mail Model (Requirements 13 & 118 + User-to-User Institutional Email)
 *
 * Represents an in-app institutional mail / dispatch delivered to a user's mailbox.
 * Supports system dispatches (Req 13 advisor_added / advisor_removed, Req 118 probation_warning,
 * Req 2 password_reset_otp) as well as direct user-to-user emails across all database accounts.
 */
const mailSchema = new mongoose.Schema(
  {
    recipient: {
      user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
      },
      email: {
        type: String,
        required: true,
        trim: true,
        lowercase: true,
      },
      fullName: {
        type: String,
        trim: true,
        default: '',
      },
      role: {
        type: String,
        trim: true,
        default: '',
      },
    },
    sender: {
      type: String,
      default: 'GUC Advising System',
      trim: true,
    },
    senderUser: {
      user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
      },
      fullName: {
        type: String,
        trim: true,
        default: '',
      },
      email: {
        type: String,
        trim: true,
        lowercase: true,
        default: '',
      },
      role: {
        type: String,
        trim: true,
        default: '',
      },
    },
    subject: {
      type: String,
      required: true,
      trim: true,
    },
    body: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      enum: [
        'advisor_added',
        'advisor_removed',
        'probation_warning',
        'direct_message',
        'password_reset_otp',
        'opportunity_interview',
        'system',
      ],
      default: 'direct_message',
      required: true,
    },
    parentMail: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Mail',
      default: null,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      default: undefined,
      select: false,
    },
    triggeredBy: {
      user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
      },
      fullName: {
        type: String,
        required: true,
        trim: true,
        default: 'GUC Advising System',
      },
      name: {
        type: String,
        trim: true,
      },
    },
    sentAt: {
      type: Date,
      default: Date.now,
    },
    emailDeliveredAt: {
      type: Date,
      default: null,
    },
    read: {
      type: Boolean,
      default: false,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Virtual for alias isRead
mailSchema.virtual('isRead')
  .get(function () {
    return this.read;
  })
  .set(function (value) {
    this.read = value;
  });

// Pre-save hook: keep triggeredBy.name in sync with fullName and ensure readAt consistency
mailSchema.pre('save', function (next) {
  if (this.triggeredBy && !this.triggeredBy.name) {
    this.triggeredBy.name = this.triggeredBy.fullName;
  }
  if (this.read && !this.readAt) {
    this.readAt = new Date();
  } else if (!this.read) {
    this.readAt = null;
  }
  next();
});

// Indexes for fast lookup by recipient user/email, sender user/email, ordered newest first, and unread counts
mailSchema.index({ 'recipient.user': 1, sentAt: -1 });
mailSchema.index({ 'recipient.email': 1, sentAt: -1 });
mailSchema.index({ 'recipient.user': 1, read: 1 });
mailSchema.index({ 'senderUser.user': 1, sentAt: -1 });
mailSchema.index({ 'senderUser.email': 1, sentAt: -1 });
mailSchema.index(
  { idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

export default mongoose.models.Mail || mongoose.model('Mail', mailSchema);
