import { useState } from 'react';
import Button from './Button';
import { EmptyState, LoadingSkeleton } from './States';

/**
 * Responsive table: sticky header, "View more" pagination, stacked rows under 640px.
 * columns: [{ key, header, render?(row), className? }]
 */
export default function DataTable({
  columns,
  rows = [],
  getRowKey = (row, index) => row.id ?? row._id ?? index,
  caption,
  pageSize = 10,
  loading = false,
  emptyTitle = 'No results',
  emptyDescription,
  onRowClick,
}) {
  const [visible, setVisible] = useState(pageSize);

  if (loading) return <LoadingSkeleton lines={5} label="Loading table" />;
  if (!rows.length) return <EmptyState title={emptyTitle} description={emptyDescription} />;

  const shown = rows.slice(0, visible);
  const remaining = rows.length - shown.length;

  return (
    <div className="ui-table-wrap">
      <div className="ui-table-scroll">
        <table className="ui-table-el">
          {caption && <caption className="visually-hidden">{caption}</caption>}
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.key} scope="col" className={col.className}>
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, index) => (
              <tr key={getRowKey(row, index)} onClick={onRowClick ? () => onRowClick(row) : undefined}>
                {columns.map((col) => (
                  <td key={col.key} data-label={typeof col.header === 'string' ? col.header : col.key} className={col.className}>
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {remaining > 0 && (
        <div className="ui-table-more">
          <Button variant="secondary" onClick={() => setVisible((count) => count + pageSize)}>
            View more ({remaining} remaining)
          </Button>
        </div>
      )}
    </div>
  );
}
