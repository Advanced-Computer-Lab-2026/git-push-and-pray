import React from 'react';
import { Link } from 'react-router-dom';

export default function UnauthorizedPage() {
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      height: '100vh',
      textAlign: 'center',
      fontFamily: 'sans-serif'
    }}>
      <h1 style={{ color: 'var(--guc-blue)', fontSize: '3rem' }}>403</h1>
      <h2>Unauthorized Access</h2>
      <p>You do not have the required permissions to view this page.</p>
      <Link to="/dashboard" style={{
        marginTop: '1rem',
        color: 'var(--guc-blue)',
        textDecoration: 'none',
        fontWeight: 'bold',
        border: '1px solid var(--guc-blue)',
        padding: '0.5rem 1rem',
        borderRadius: '4px'
      }}>
        Return to Dashboard
      </Link>
    </div>
  );
}
