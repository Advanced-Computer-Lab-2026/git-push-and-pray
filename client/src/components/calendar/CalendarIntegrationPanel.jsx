import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { calendarIntegrationService } from '../../services/calendarIntegrationService';
import LoadingState from '../common/LoadingState';
import './CalendarIntegrationPanel.css';

const PROVIDERS = [
  { id: 'google', name: 'Google Calendar' },
];

// Decorative icons (the buttons keep their text labels as their accessible names).
const CalendarIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
    <path d="M16 2.5v4M8 2.5v4M3 10h18" />
    <path d="M8 14h2M14 14h2M8 17.5h2" />
  </svg>
);

const SyncIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" />
    <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" />
    <path d="M21 3v5h-5M3 21v-5h5" />
  </svg>
);

const LinkIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
    <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
  </svg>
);

const GlobeIcon = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
  </svg>
);

const CALLBACK_ERRORS = Object.freeze({
  denied: 'Calendar access was not approved, so nothing was connected.',
  failed: 'The calendar could not be connected. Please try again.',
});

const errorMessage = (error) =>
  error.response?.data?.message || error.message || 'Calendar request failed.';

function formatDate(value) {
  if (!value) return 'Not synced yet';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not synced yet' : date.toLocaleString();
}

export default function CalendarIntegrationPanel() {
  const [connections, setConnections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [connectingProvider, setConnectingProvider] = useState('');
  const [syncingProvider, setSyncingProvider] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();

  const providerNames = useMemo(
    () => Object.fromEntries(PROVIDERS.map(({ id, name }) => [id, name])),
    [],
  );
  const refreshConnections = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setConnections(await calendarIntegrationService.getConnections());
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshConnections();
  }, [refreshConnections]);

  useEffect(() => {
    const result = searchParams.get('calendar');
    if (result !== 'connected' && result !== 'error') return;
    if (result === 'connected') {
      const provider = searchParams.get('provider');
      setStatus(`${providerNames[provider] || 'Calendar'} connected successfully.`);
    } else {
      setError(CALLBACK_ERRORS[searchParams.get('code')] || CALLBACK_ERRORS.failed);
    }
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('calendar');
    nextParams.delete('provider');
    nextParams.delete('code');
    setSearchParams(nextParams, { replace: true });
  }, [providerNames, searchParams, setSearchParams]);

  const handleConnect = async (provider) => {
    setConnectingProvider(provider);
    setError('');
    setStatus('');
    try {
      const { authorizationUrl } = await calendarIntegrationService.connect(provider);
      if (!authorizationUrl) throw new Error('The calendar provider did not return an authorization link.');
      window.location.assign(authorizationUrl);
    } catch (requestError) {
      setError(errorMessage(requestError));
      setConnectingProvider('');
    }
  };

  const handleSync = async (provider) => {
    setSyncingProvider(provider);
    setError('');
    setStatus('');
    try {
      const result = await calendarIntegrationService.sync(provider);
      setStatus(
        `${providerNames[provider]} synced: ${result.eventCount} recurring event${result.eventCount === 1 ? '' : 's'}.`,
      );
      await refreshConnections();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSyncingProvider('');
    }
  };

  const connectionsByProvider = new Map(connections.map((connection) => [connection.provider, connection]));

  return (
    <section className="calendar-integration-panel" aria-labelledby="calendar-integration-heading">
      <header className="calendar-integration-header">
        <span className={`calendar-emblem ${syncingProvider ? 'is-syncing' : ''}`} aria-hidden="true">
          <CalendarIcon />
          <span className="calendar-emblem-badge"><SyncIcon /></span>
        </span>
        <div className="calendar-integration-titles">
          <p className="calendar-integration-eyebrow">Calendar sync</p>
          <h2 id="calendar-integration-heading">Calendar synchronization</h2>
          <p>Connect an account to sync your processed schedule as weekly events through the current teaching term.</p>
        </div>
        <span className="calendar-timezone"><GlobeIcon />Africa/Cairo</span>
      </header>

      {error && <p className="calendar-feedback calendar-feedback-error" role="alert">{error}</p>}
      {status && <p className="calendar-feedback calendar-feedback-success" role="status">{status}</p>}

      <div className="calendar-provider-list">
        {PROVIDERS.map(({ id, name }) => {
          const connection = connectionsByProvider.get(id);
          const busy = connectingProvider === id || syncingProvider === id;
          return (
            <article className={`calendar-provider-card is-${id}${connection ? ' is-connected' : ''}`} key={id}>
              <span className="calendar-provider-icon" aria-hidden="true"><CalendarIcon /></span>
              <div className="calendar-provider-details">
                <div className="calendar-provider-title">
                  <h3>{name}</h3>
                  <span className={`calendar-connection-state${connection ? ' is-connected' : ''}`}>
                    {connection ? 'Connected' : 'Not connected'}
                  </span>
                </div>
                <p>
                  {connection
                    ? `Last synced: ${formatDate(connection.lastSyncedAt)}`
                    : 'Authorize access to your calendar. Your calendar password is never requested or stored.'}
                </p>
              </div>
              <div className="calendar-provider-actions">
                {connection && (
                  <button
                    type="button"
                    className={`calendar-action calendar-action-sync${syncingProvider === id ? ' is-busy' : ''}`}
                    onClick={() => handleSync(id)}
                    disabled={busy || loading}
                  >
                    <SyncIcon />
                    {syncingProvider === id ? 'Syncing…' : 'Sync schedule'}
                  </button>
                )}
                <button
                  type="button"
                  className="calendar-action calendar-action-connect"
                  onClick={() => handleConnect(id)}
                  disabled={busy || loading}
                >
                  <LinkIcon />
                  {connectingProvider === id
                    ? <LoadingState as="span" compact label="Connecting" />
                    : connection ? 'Reconnect' : 'Connect'}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <footer className="calendar-integration-footer">
        {loading
          ? <LoadingState as="p" compact className="calendar-loading" label="Loading calendar connections" />
          : <p className="calendar-note">Events repeat weekly in your calendar and update when you sync again.</p>}
        <button type="button" className="calendar-refresh" onClick={refreshConnections} disabled={loading}>
          <SyncIcon />
          Refresh connection status
        </button>
      </footer>
    </section>
  );
}