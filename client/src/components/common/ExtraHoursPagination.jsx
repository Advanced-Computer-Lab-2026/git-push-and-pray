import React, { useRef } from 'react';

export default function ExtraHoursPagination({
  page = 1,
  totalPages = 1,
  onPageChange,
  variant = 'footer',
}) {
  const rootRef = useRef(null);
  const safeTotal = Math.max(1, Number(totalPages) || 1);
  const safePage = Math.min(Math.max(1, Number(page) || 1), safeTotal);

  const goToPage = (targetPage) => {
    if (!onPageChange) return;
    onPageChange(targetPage);

    setTimeout(() => {
      const el = rootRef.current;
      if (!el) return;
      const container =
        el.closest(
          'section, .offering-list-card, .student-directory-table-wrap, .ehr-layout, .cehr-table-section, .extra-hours-records-results-card, .ehrp-panel, .ehwp-panel, .ehsh-section, .ehfh-section, .ehr-export-page',
        ) || el.parentElement;

      const topOption =
        container?.querySelector(
          '.cards-grid > :first-child, .ehr-list > li:first-child button, .ehsh-cards > article:first-child, tbody tr:first-child',
        ) || container;

      const anchorEl = container || topOption;

      if (anchorEl && typeof window !== 'undefined' && typeof anchorEl.getBoundingClientRect === 'function') {
        const rect = anchorEl.getBoundingClientRect();
        const targetY = Math.max(0, rect.top + (window.scrollY || window.pageYOffset || 0) - 120);
        if (typeof window.scrollTo === 'function') {
          window.scrollTo({ top: targetY, behavior: 'smooth' });
        } else if (typeof anchorEl.scrollIntoView === 'function') {
          anchorEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        if (topOption && typeof topOption.focus === 'function' && topOption.tagName === 'BUTTON') {
          topOption.focus({ preventScroll: true });
        }
      }
    }, 40);
  };

  return (
    <div
      ref={rootRef}
      className={`eh-pagination${variant === 'card' ? ' eh-pagination--card' : ''}`}
      data-testid="eh-pagination"
    >
      <button
        type="button"
        className="eh-pagination-btn"
        disabled={safePage <= 1}
        onClick={() => goToPage(safePage - 1)}
      >
        Previous
      </button>
      <span className="eh-pagination-info">
        Page {safePage} of {safeTotal}
      </span>
      <button
        type="button"
        className="eh-pagination-btn"
        disabled={safePage >= safeTotal}
        onClick={() => goToPage(safePage + 1)}
      >
        Next
      </button>
    </div>
  );
}
