import { useEffect, useState } from 'react';
import { getAdvisorWalletBalanceAndTransactions } from '../services/view_advisor_wallet_bal_trans';
import DataTable from '../components/common/DataTable';
import StatusChip from '../components/common/StatusChip';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/common/States';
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

const COLUMNS = [
  {
    key: 'type',
    header: 'Transaction',
    render: (transaction) => (
      <StatusChip tone={transaction.type === 'refund_credit' ? 'success' : 'neutral'}>
        {getTransactionLabel(transaction.type)}
      </StatusChip>
    ),
  },
  { key: 'reference', header: 'Related to', render: getTransactionReference },
  { key: 'date', header: 'Date', render: (transaction) => formatDate(transaction.date) },
  {
    key: 'amount',
    header: 'Amount',
    className: 'wallet-amount',
    render: (transaction) => {
      const isCredit = transaction.type === 'refund_credit';
      return (
        <span className={isCredit ? 'is-credit' : 'is-debit'}>
          {isCredit ? '+' : '−'}{currencyFormatter.format(transaction.amount)}
        </span>
      );
    },
  },
  { key: 'balance', header: 'Balance after', render: (transaction) => currencyFormatter.format(transaction.resultingBalance) },
];

export default function ViewAdvisorWalletBalanceTransactions() {
  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshCount, setRefreshCount] = useState(0);

  useEffect(() => {
    document.title = 'Wallet · GUC Schedule';
  }, []);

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
  const reload = () => setRefreshCount((count) => count + 1);

  return (
    <section className="wallet-page" aria-labelledby="wallet-heading">
      <header className="page-header-container">
        <div className="page-title-group">
          <h1 id="wallet-heading">My wallet</h1>
          <p className="page-subtitle">Your available balance and wallet activity. Amounts are in Egyptian pounds (EGP).</p>
        </div>
        <button type="button" className="btn-secondary" onClick={reload} disabled={loading} aria-label="Refresh wallet history">
          Refresh
        </button>
      </header>

      <div className="wallet-balance" aria-label="Wallet balance">
        <span className="wallet-balance__label">Available balance</span>
        {loading ? (
          <span className="wallet-balance__amount wallet-skeleton" aria-label="Loading balance" />
        ) : error ? (
          <span className="wallet-balance__amount is-muted">Unavailable</span>
        ) : (
          <span className="wallet-balance__amount">{currencyFormatter.format(wallet?.balance ?? 0)}</span>
        )}
      </div>

      <section aria-labelledby="wallet-history-heading">
        <h2 id="wallet-history-heading">Transaction history</h2>

        {error ? (
          <ErrorState title="Wallet unavailable" message={error} onRetry={reload} />
        ) : loading ? (
          <LoadingSkeleton lines={4} label="Loading your transactions" />
        ) : transactions.length === 0 ? (
          <EmptyState title="No transactions yet" description="Wallet payments and refunds will appear here when available." />
        ) : (
          <>
            <DataTable columns={COLUMNS} rows={transactions} caption="Wallet transactions" pageSize={10} />
            <p className="wallet-count">
              {transactions.length} {transactions.length === 1 ? 'transaction' : 'transactions'}
            </p>
          </>
        )}
      </section>
    </section>
  );
}
