import mongoose from 'mongoose';

const walletSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    balance: { type: Number, required: true, min: 0, default: 0 },
    currency: { type: String, enum: ['EGP'], default: 'EGP' },
  },
  { timestamps: true, collection: 'wallets' },
);

export default mongoose.models.Wallet || mongoose.model('Wallet', walletSchema);
