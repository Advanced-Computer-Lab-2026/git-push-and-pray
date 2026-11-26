import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import ExtraHoursStatusHistorySection from '../components/advising/ExtraHoursStatusHistorySection';
import ExtraHoursWithdrawPanel from '../components/advising/ExtraHoursWithdrawPanel';
import ExtraHoursReversalPanel from '../components/advising/ExtraHoursReversalPanel';
import ExtraHoursRecords from './ExtraHoursRecords';
import CoordinatorExtraHoursFinancialRecordsPage from './CoordinatorExtraHoursFinancialRecordsPage';
import './ExtraHoursHubPage.css';
import PageHero from '../components/common/PageHero';

/**
 * Unified Extra credit hours
 * 
 * Consolidates the three extra-hours views into one categorized workspace:
 * 1. Status & Decision History (Requests, decisions, and advisor withdraws)
 * 2. Financial Records (Itemized payment records and settlement options)
 * 3. Financial Export (CSV download and audit summaries)
 */
export default function ExtraHoursHubPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const isAdvisor = user?.role === ROLES.ADVISOR;
  const isCoordinator = user?.role === ROLES.COORDINATOR;
  const isAdmin = user?.role === ROLES.ADMINISTRATOR;

  // Determine initial tab from query param or role default
  const requestedTab = searchParams.get('tab');
  const validTabs = ['status', 'records', 'export'];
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

      {/* 3-Category Navigation Bar */}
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
            <span>Decisions</span>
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
          <span>Records</span>
        </button>

        <button
          type="button"
          className={`hub-category-btn ${activeTab === 'export' ? 'active' : ''}`}
          aria-pressed={activeTab === 'export'}
          onClick={() => handleTabChange('export')}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" x2="12" y1="15" y2="3" />
          </svg>
          <span>CSV export</span>
        </button>
      </nav>

      {/* Tab Panels */}
      <div className="hub-content-container">
        {activeTab === 'status' && (
          <div className="hub-panel">
            {isCoordinator && (
              <div style={{ marginBottom: '1.25rem', display: 'flex', justifyContent: 'flex-end' }}>
                <Link to="/coordinator/extra-hours" className="btn-primary" style={{ textDecoration: 'none' }}>
                  Review extra-hours requests
                </Link>
              </div>
            )}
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
            <ExtraHoursRecords embedded key={historyRefresh} />
            {(isCoordinator || isAdmin) && (
              <ExtraHoursReversalPanel onReversed={() => setHistoryRefresh((n) => n + 1)} />
            )}
          </div>
        )}

        {activeTab === 'export' && (
          <div className="hub-panel">
            <CoordinatorExtraHoursFinancialRecordsPage embedded />
          </div>
        )}
      </div>
    </div>
  );
}
