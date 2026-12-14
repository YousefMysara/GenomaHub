export function TableSkeletonRows({ rows = 6, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, r) => (
        <tr key={r}>
          {Array.from({ length: cols }).map((__, c) => (
            <td key={c}>
              <div
                className="skeleton skeleton-text"
                style={{ width: c === 0 ? '70%' : c === cols - 1 ? '50%' : '85%' }}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  )
}

export function DashboardSkeleton() {
  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <div className="skeleton skeleton-title" style={{ width: 220, height: 28, marginBottom: 8 }} />
        <div className="skeleton skeleton-text" style={{ width: 320 }} />
      </div>
      <div className="stats-grid">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="stat-card">
            <div className="skeleton" style={{ width: 48, height: 48, borderRadius: 'var(--radius-md)' }} />
            <div style={{ flex: 1 }}>
              <div className="skeleton skeleton-title" style={{ width: '60%', marginBottom: 8 }} />
              <div className="skeleton skeleton-text" style={{ width: '80%' }} />
            </div>
          </div>
        ))}
      </div>
      <div className="grid-2" style={{ marginBottom: 'var(--space-xl)' }}>
        <div className="card" style={{ height: 320 }}>
          <div className="skeleton skeleton-title" style={{ marginBottom: 16 }} />
          <div className="skeleton" style={{ height: 240 }} />
        </div>
        <div className="card" style={{ height: 320 }}>
          <div className="skeleton skeleton-title" style={{ marginBottom: 16 }} />
          <div className="skeleton" style={{ height: 240 }} />
        </div>
      </div>
    </div>
  )
}

export function CardsSkeleton({ count = 6 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="card" style={{ padding: 'var(--space-xl)' }}>
          <div className="skeleton skeleton-title" style={{ width: '65%', marginBottom: 14 }} />
          <div className="skeleton skeleton-text" style={{ width: '45%', marginBottom: 8 }} />
          <div className="skeleton skeleton-text" style={{ width: '80%' }} />
        </div>
      ))}
    </>
  )
}
