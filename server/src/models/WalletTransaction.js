import mongoose from 'mongoose';

const walletTransactionSchema = new mongoose.Schema(
  {
    wallet: { type: mongoose.Schema.Types.ObjectId, ref: 'Wallet', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['refund_credit', 'payment_debit', 'tutor_reward_credit'], required: true },
    amount: { type: Number, required: true, min: 0.01 },
    currency: { type: String, enum: ['EGP'], default: 'EGP' },
    relatedRequest: { type: String, trim: true, default: null },
    relatedPayment: { type: String, trim: true, default: null },
    resultingBalance: { type: Number, required: true, min: 0 },
  },
  { timestamps: true, collection: 'wallettransactions' },
);

walletTransactionSchema.index({ wallet: 1, createdAt: -1, _id: -1 });

walletTransactionSchema.pre('validate', function validateRelation(next) {
  if (!this.relatedRequest && !this.relatedPayment) {
    this.invalidate('relatedRequest', 'A transaction must reference a request or payment.');
  }
  next();
});

export default
  mongoose.models.WalletTransaction ||
  mongoose.model('WalletTransaction', walletTransactionSchema);
