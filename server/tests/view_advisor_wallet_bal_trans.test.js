import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import Wallet from '../src/models/Wallet.js';
import WalletTransaction from '../src/models/WalletTransaction.js';
import { createMockToken } from '../src/middleware/authMiddleware.js';

test('wallet history returns balance and related refund/payment transactions', async () => {
  const oldReadyState = mongoose.connection.readyState;
  const oldWalletFindOne = Wallet.findOne;
  const oldTransactionFind = WalletTransaction.find;
  const studentId = '507f1f77bcf86cd799439011';
  const walletId = '507f1f77bcf86cd799439012';
  const transactionId = '507f1f77bcf86cd799439013';

  mongoose.connection.readyState = 1;
  Wallet.findOne = (query) => {
    assert.equal(String(query.student), studentId);
    return {
      select() {
        return { lean: async () => ({ _id: walletId, balance: 700, currency: 'EGP' }) };
      },
    };
  };
  WalletTransaction.find = (query) => {
    assert.equal(String(query.wallet), walletId);
    assert.equal(String(query.student), studentId);
    return {
      select() {
        return {
          sort(sort) {
            assert.deepEqual(sort, { createdAt: -1, _id: -1 });
            return {
              lean: async () => [
                {
                  _id: transactionId,
                  type: 'refund_credit',
                  amount: 200,
                  currency: 'EGP',
                  relatedRequest: 'request-123',
                  relatedPayment: null,
                  resultingBalance: 700,
                  createdAt: new Date('2026-10-01T12:00:00.000Z'),
                },
              ],
            };
          },
        };
      },
    };
  };

  try {
    const token = createMockToken({ role: 'advising-student', _id: studentId });
    const response = await request(app)
      .get('/api/advisor-wallet')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(response.status, 200);
    assert.deepEqual(response.body.data, {
      balance: 700,
      currency: 'EGP',
      transactions: [
        {
          id: transactionId,
          type: 'refund_credit',
          amount: 200,
          currency: 'EGP',
          date: '2026-10-01T12:00:00.000Z',
          relatedRequest: 'request-123',
          relatedPayment: null,
          resultingBalance: 700,
        },
      ],
    });
  } finally {
    Wallet.findOne = oldWalletFindOne;
    WalletTransaction.find = oldTransactionFind;
    mongoose.connection.readyState = oldReadyState;
  }
});

test('wallet history is restricted to students (staff are refused)', async () => {
  // Normal students may see their wallet too: they earn peer-tutor rewards there.
  const token = createMockToken({ role: 'advisor', _id: '507f1f77bcf86cd799439011' });
  const response = await request(app)
    .get('/api/advisor-wallet')
    .set('Authorization', `Bearer ${token}`);

  assert.equal(response.status, 403);
  assert.equal(response.body.success, false);
});

test('wallet history returns 503 when the database is disconnected', async () => {
  const token = createMockToken({ role: 'advising-student', _id: '507f1f77bcf86cd799439011' });
  const response = await request(app)
    .get('/api/advisor-wallet')
    .set('Authorization', `Bearer ${token}`);

  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
});

test('wallet history rejects an advising-student token without a user ID', async () => {
  const token = createMockToken({ role: 'advising-student' });
  const response = await request(app)
    .get('/api/advisor-wallet')
    .set('Authorization', `Bearer ${token}`);

  assert.equal(response.status, 401);
  assert.equal(response.body.success, false);
});
