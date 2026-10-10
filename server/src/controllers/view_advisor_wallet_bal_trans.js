import mongoose from 'mongoose';
import Wallet from '../models/Wallet.js';
import WalletTransaction from '../models/WalletTransaction.js';
import { AppError } from '../utils/AppError.js';
import { success } from '../utils/apiResponse.js';

export async function viewAdvisorWalletBalanceAndTransactions(req, res, next) {
  try {
    const studentId = req.user?._id || req.user?.id || req.user?.userId;
    if (!studentId || !mongoose.isValidObjectId(studentId)) {
      throw new AppError('Authenticated student ID is missing or invalid.', 401);
    }

    if (mongoose.connection.readyState !== 1) {
      throw new AppError('Database is not connected.', 503);
    }

    const wallet = await Wallet.findOne({ student: studentId })
      .select('_id balance currency')
      .lean();

    const transactions = wallet
      ? await WalletTransaction.find({ wallet: wallet._id, student: studentId })
          .select('type amount currency relatedRequest relatedPayment resultingBalance createdAt')
          .sort({ createdAt: -1, _id: -1 })
          .lean()
      : [];

    return success(
      res,
      {
        balance: wallet?.balance ?? 0,
        currency: wallet?.currency || 'EGP',
        transactions: transactions.map((transaction) => ({
          id: String(transaction._id),
          type: transaction.type,
          amount: transaction.amount,
          currency: transaction.currency,
          date: transaction.createdAt,
          relatedRequest: transaction.relatedRequest,
          relatedPayment: transaction.relatedPayment,
          resultingBalance: transaction.resultingBalance,
        })),
      },
      'Wallet balance and transactions retrieved',
    );
  } catch (error) {
    return next(error);
  }
}
