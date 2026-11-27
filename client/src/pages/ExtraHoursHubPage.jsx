import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import ExtraHoursStatusHistorySection from '../components/advising/ExtraHoursStatusHistorySection';
import ExtraHoursWithdrawPanel from '../components/advising/ExtraHoursWithdrawPanel';
import ExtraHoursRecords from './ExtraHoursRecords';
import './ExtraHoursHubPage.css';
import PageHero from '../components/common/PageHero';
import ExtraHoursReversalPanel from '../components/advising/ExtraHoursReversalPanel';

/**
 * Unified Extra credit hours
 * 
 * Consolidates extra-hours views into two categories:
 * 1. Status & Decision History (Requests, decisions, and advisor withdraws)
 * 2. Financial Records (filtered payment and deferred-charge records with CSV export)
 */
export default function ExtraHoursHubPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const isAdvisor = user?.role === ROLES.ADVISOR;
  const isCoordinator = user?.role === ROLES.COORDINATOR;
  const isAdmin = user?.role === ROLES.ADMINISTRATOR;

  // Determine initial tab from query param or role default
  const requestedTab = searchParams.get('tab');
  const validTabs = ['status', 'records', 'reversals'];
  const defaultTab = isAdmin ? 'records' : 'status';
  const currentTab = validTabs.includes(requestedTab) ? requestedTab : defaultTab;

  const [activeTab, setActiveTab] = useState(currentTab);
  const [historyRefresh, setHistoryRefresh] = useState(0);

  useEffect(() => {
    if (requestedTab && validTabs.includes(requestedTab)) {
      setActiveTab(requestedTab);
    }
  }, [requestedTab]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  return (
    <div className="extra-hours-hub-page">
      <PageHero
        title="Extra Credit Hours Hub"
      />

      {/* Category Navigation Bar */}
      <nav className="hub-category-bar" aria-label="Extra Hours Categories">
        {(isCoordinator || isAdvisor) && (
          <button
            type="button"
            className={`hub-category-btn ${activeTab === 'status' ? 'active' : ''}`}
            aria-pressed={activeTab === 'status'}
            onClick={() => handleTabChange('status')}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 14 14" />
            </svg>
            <span>Decision History</span>
          </button>
        )}

        <button
          type="button"
          className={`hub-category-btn ${activeTab === 'records' ? 'active' : ''}`}
          aria-pressed={activeTab === 'records'}
          onClick={() => handleTabChange('records')}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect width="20" height="14" x="2" y="5" rx="2" />
            <line x1="2" x2="22" y1="10" y2="10" />
          </svg>
          <span>Financial Records</span>
        </button>

        {(isCoordinator || isAdmin) && (
          <button
            type="button"
            className={`hub-category-btn ${activeTab === 'reversals' ? 'active' : ''}`}
            aria-pressed={activeTab === 'reversals'}
            onClick={() => handleTabChange('reversals')}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <polyline points="3 3 3 8 8 8" />
            </svg>
            <span>Financial Reversals</span>
          </button>
        )}

        {isCoordinator && (
          <Link to="/coordinator/extra-hours" className="btn-primary hub-review-action">
            Review extra-hours requests
          </Link>
        )}
      </nav>

      {/* Tab Panels */}
      <div className="hub-content-container">
        {activeTab === 'status' && (
          <div className="hub-panel">
            {isAdvisor && (
              <ExtraHoursWithdrawPanel onWithdrawn={() => setHistoryRefresh((n) => n + 1)} />
            )}
            <ExtraHoursStatusHistorySection
              showStudentSearch={true}
              refreshTrigger={historyRefresh}
            />
          </div>
        )}

        {activeTab === 'records' && (
          <div className="hub-panel">
            <ExtraHoursRecords
              embedded
              key={historyRefresh}
            />
          </div>
        )}

        {activeTab === 'reversals' && (
          <div className="hub-panel">
            {(isCoordinator || isAdmin) && (
              <ExtraHoursReversalPanel
                focusedRequestId={searchParams.get('requestId')}
                onReversed={() => setHistoryRefresh((n) => n + 1)}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
