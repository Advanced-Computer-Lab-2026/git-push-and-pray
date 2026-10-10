import { useEffect, useState } from 'react';
import { getAdvisorWalletBalanceAndTransactions } from '../services/view_advisor_wallet_bal_trans';
import './view_advisor_wallet_bal_trans.css';

const currencyFormatter = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'EGP',
  maximumFractionDigits: 2,
});

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : dateFormatter.format(date);
}

function getTransactionLabel(type) {
  return type === 'refund_credit' ? 'Refund credit' : 'Payment debit';
}

function getTransactionReference(transaction) {
  const references = [
    transaction.relatedRequest && `Request ${transaction.relatedRequest}`,
    transaction.relatedPayment && `Payment ${transaction.relatedPayment}`,
  ].filter(Boolean);
  return references.length > 0 ? references.join(' · ') : '—';
}

export default function ViewAdvisorWalletBalanceTransactions() {
  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshCount, setRefreshCount] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadWallet() {
      setLoading(true);
      setError('');

      try {
        const data = await getAdvisorWalletBalanceAndTransactions();
        if (active) setWallet(data);
      } catch {
        if (active) setError('We could not load your wallet. Please try again.');
      } finally {
        if (active) setLoading(false);
      }
    }

    loadWallet();
    return () => {
      active = false;
    };
  }, [refreshCount]);

  const transactions = wallet?.transactions || [];

  return (
    <main className="wallet-page">
      <div className="wallet-page__container">
        <header className="wallet-page__header">
          <div className="wallet-page__identity">
            <div className="wallet-page__mark" aria-hidden="true">G</div>
            <span>GUC Student Portal</span>
          </div>
          <span className="wallet-page__secure-label">
            <span className="wallet-page__secure-dot" aria-hidden="true" />
            Personal wallet
          </span>
        </header>

        <section className="wallet-page__intro" aria-labelledby="wallet-heading">
          <p className="wallet-page__eyebrow">STUDENT FINANCE</p>
          <h1 id="wallet-heading">My wallet</h1>
          <p className="wallet-page__description">
            View your available balance and keep track of wallet activity.
          </p>
        </section>

        <section className="wallet-balance" aria-label="Wallet balance">
          <div className="wallet-balance__content">
            <span className="wallet-balance__label">Available balance</span>
            {loading ? (
              <span className="wallet-balance__amount wallet-skeleton" aria-label="Loading balance" />
            ) : error ? (
              <span className="wallet-balance__amount wallet-balance__amount--muted">Unavailable</span>
            ) : (
              <span className="wallet-balance__amount">
                {currencyFormatter.format(wallet?.balance ?? 0)}
              </span>
            )}
            <span className="wallet-balance__note">Your current wallet funds</span>
          </div>
          <div className="wallet-balance__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H20v14H6.5A2.5 2.5 0 0 1 4 16.5v-9Z" />
              <path d="M4 8h13a3 3 0 0 1 3 3v3h-5a2.5 2.5 0 0 1 0-5h5M15 11.5h.01" />
            </svg>
          </div>
          <div className="wallet-balance__decoration" aria-hidden="true" />
        </section>

        <section className="wallet-history" aria-labelledby="wallet-history-heading">
          <div className="wallet-history__heading">
            <div>
              <h2 id="wallet-history-heading">Transaction history</h2>
              <p>Refunds and payments made through your wallet</p>
            </div>
            <button
              className="wallet-refresh"
              type="button"
              onClick={() => setRefreshCount((count) => count + 1)}
              disabled={loading}
              aria-label="Refresh wallet history"
            >
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M16.4 8a6.5 6.5 0 0 0-11.8-2L3 8m0 0V4.5M3 8h3.5M3.6 12a6.5 6.5 0 0 0 11.8 2L17 12m0 0v3.5M17 12h-3.5" />
              </svg>
              Refresh
            </button>
          </div>

          {error ? (
            <div className="wallet-message wallet-message--error" role="alert">
              <span>{error}</span>
              <button type="button" onClick={() => setRefreshCount((count) => count + 1)}>
                Try again
              </button>
            </div>
          ) : loading ? (
            <div className="wallet-message" role="status">Loading your transactions…</div>
          ) : transactions.length === 0 ? (
            <div className="wallet-empty">
              <div className="wallet-empty__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none">
                  <path d="M5 5.5h14v13H5zM8 9h8M8 12h8M8 15h4" />
                </svg>
              </div>
              <h3>No transactions yet</h3>
              <p>Wallet payments and refunds will appear here when available.</p>
            </div>
          ) : (
            <div className="wallet-table-wrap">
              <table className="wallet-table">
                <thead>
                  <tr>
                    <th scope="col">Transaction</th>
                    <th scope="col">Related to</th>
                    <th scope="col">Date</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Balance after</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((transaction) => {
                    const isCredit = transaction.type === 'refund_credit';
                    return (
                      <tr key={transaction.id}>
                        <td>
                          <span className={`wallet-transaction-type ${isCredit ? 'is-credit' : 'is-debit'}`}>
                            <span aria-hidden="true">{isCredit ? '+' : '−'}</span>
                            {getTransactionLabel(transaction.type)}
                          </span>
                        </td>
                        <td className="wallet-table__reference">{getTransactionReference(transaction)}</td>
                        <td className="wallet-table__date">{formatDate(transaction.date)}</td>
                        <td className={`wallet-table__amount ${isCredit ? 'is-credit' : 'is-debit'}`}>
                          {isCredit ? '+' : '−'}{currencyFormatter.format(transaction.amount)}
                        </td>
                        <td className="wallet-table__balance">
                          {currencyFormatter.format(transaction.resultingBalance)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {!loading && !error && transactions.length > 0 && (
            <p className="wallet-history__count">
              {transactions.length} {transactions.length === 1 ? 'transaction' : 'transactions'}
            </p>
          )}
        </section>

        <footer className="wallet-page__footer">
          <span>German University in Cairo</span>
          <span>Amounts shown in Egyptian pounds (EGP)</span>
        </footer>
      </div>
    </main>
  );
}
