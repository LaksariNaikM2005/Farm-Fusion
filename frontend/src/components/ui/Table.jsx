import { LoadingState, EmptyState } from './States';

export function Table({
  columns = [],
  data = [],
  loading = false,
  emptyTitle = 'No data available',
  emptyDescription = 'There are no records to display at this time.',
  keyField = '_id',
  onRowClick,
  className = '',
}) {
  if (loading) {
    return (
      <div className="table-container">
        <LoadingState text="Loading data..." />
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="table-container p-6">
        <EmptyState title={emptyTitle} description={emptyDescription} />
      </div>
    );
  }

  return (
    <div className={`table-container ${className}`}>
      <table className="table-modern">
        <thead>
          <tr>
            {columns.map((col, idx) => (
              <th 
                key={col.key || idx} 
                style={col.width ? { width: col.width } : undefined}
                className={col.className || ''}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row, rIdx) => {
            const rowKey = row[keyField] || rIdx;
            return (
              <tr 
                key={rowKey}
                onClick={() => onRowClick && onRowClick(row)}
                style={{ cursor: onRowClick ? 'pointer' : 'default' }}
              >
                {columns.map((col, cIdx) => (
                  <td key={col.key || cIdx} className={col.cellClassName || ''}>
                    {col.render ? col.render(row[col.key], row, rIdx) : row[col.key]}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
