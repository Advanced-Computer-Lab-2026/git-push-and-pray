import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { calendarIntegrationService } from '../../services/calendarIntegrationService';
import './CalendarIntegrationPanel.css';

const PROVIDERS = [
  { id: 'google', name: 'Google Calendar' },
  { id: 'microsoft', name: 'Microsoft Outlook' },
];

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
    if (searchParams.get('calendar') !== 'connected') return;
    const provider = searchParams.get('provider');
    setStatus(`${providerNames[provider] || 'Calendar'} connected successfully.`);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('calendar');
    nextParams.delete('provider');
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
        <div>
          <p className="calendar-integration-eyebrow">Requirement 116</p>
          <h2 id="calendar-integration-heading">Calendar synchronization</h2>
          <p>Connect an account to sync your processed schedule as weekly events through the current teaching term.</p>
        </div>
        <span className="calendar-timezone">Africa/Cairo</span>
      </header>

      {error && <p className="calendar-feedback calendar-feedback-error" role="alert">{error}</p>}
      {status && <p className="calendar-feedback calendar-feedback-success" role="status">{status}</p>}

      <div className="calendar-provider-list">
        {PROVIDERS.map(({ id, name }) => {
          const connection = connectionsByProvider.get(id);
          const busy = connectingProvider === id || syncingProvider === id;
          return (
            <article className="calendar-provider-card" key={id}>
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
                    className="calendar-action calendar-action-sync"
                    onClick={() => handleSync(id)}
                    disabled={busy || loading}
                  >
                    {syncingProvider === id ? 'Syncing…' : 'Sync schedule'}
                  </button>
                )}
                <button
                  type="button"
                  className="calendar-action calendar-action-connect"
                  onClick={() => handleConnect(id)}
                  disabled={busy || loading}
                >
                  {connectingProvider === id ? 'Connecting…' : connection ? 'Reconnect' : 'Connect'}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {loading && <p className="calendar-loading" role="status">Loading calendar connections…</p>}
      <button type="button" className="calendar-refresh" onClick={refreshConnections} disabled={loading}>
        Refresh connection status
      </button>
    </section>
  );
}
