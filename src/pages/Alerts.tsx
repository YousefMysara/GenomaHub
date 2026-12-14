import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Clock, DollarSign, Package, TrendingDown, ArrowDown, RefreshCw } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import { supabase } from '../lib/supabase'
import { getDaysUntil } from '../lib/formatters'
import type { CriticalAlertRow } from '../types/models'

const CHART_COLORS = ['#b91c1c', '#1f2937', '#ef4444', '#6b7280', '#991b1b']

interface LowStockAlert {
  id: string
  name: string
  item_code: string
  item_type: string
  quantity: number
  reorder_level: number
}

interface ExpiringAlert {
  id: string
  name: string
  item_code: string
  lot_number?: string | null
  quantity: number
  expiry_date?: string | null
  urgency: string
}

interface ValuationRow {
  id: string
  quantity: number
  category?: string
  base_price: number
}

export default function Alerts() {
  const [alerts, setAlerts] = useState<{ lowStock: LowStockAlert[]; expiring: ExpiringAlert[] }>({
    lowStock: [],
    expiring: [],
  })
  const [inventory, setInventory] = useState<ValuationRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'lowstock' | 'expiry' | 'valuation'>('lowstock')
  const [nowMs] = useState(() => Date.now())

  const fetchAlerts = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true)
    try {
      const [alertsRes, invRes] = await Promise.all([
        supabase.from('v_critical_alerts').select('*'),
        supabase
          .from('inventory')
          .select('id, quantity, product:products(name, category, base_price)')
          .eq('status', 'Available'),
      ])

      if (alertsRes.error) throw alertsRes.error
      if (invRes.error) throw invRes.error

      const dbAlerts = (alertsRes.data || []) as CriticalAlertRow[]

      const lowStock: LowStockAlert[] = dbAlerts
        .filter((item) => item.alert_type === 'low_stock')
        .map((item) => ({
          id: item.product_id,
          name: item.product_name,
          item_code: item.item_code,
          item_type: item.item_type,
          quantity: item.quantity,
          reorder_level: item.reorder_level,
        }))

      const expiring: ExpiringAlert[] = dbAlerts
        .filter((item) => item.alert_type === 'expiring' || item.alert_type === 'expired')
        .map((item) => ({
          id: item.inventory_id || item.alert_key,
          name: item.product_name,
          item_code: item.item_code,
          lot_number: item.lot_number,
          quantity: item.quantity,
          expiry_date: item.expiry_date,
          urgency: item.urgency,
        }))

      const valuationInventory: ValuationRow[] = (invRes.data || []).map(
        (i: {
          id: string
          quantity: number
          product?: { category?: string; base_price?: number } | Array<{ category?: string; base_price?: number }> | null
        }) => {
          const prod = Array.isArray(i.product) ? i.product[0] : i.product
          return {
            id: i.id,
            quantity: i.quantity,
            category: prod?.category,
            base_price: prod?.base_price || 0,
          }
        }
      )

      setAlerts({ lowStock, expiring })
      setInventory(valuationInventory)
      setError(null)
    } catch (err) {
      console.error('Error fetching alerts & valuation:', err)
      setError(err instanceof Error ? err.message : 'Failed to load alerts data.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(() => fetchAlerts(false))
  }, [fetchAlerts])

  if (loading) {
    return (
      <div className="animate-fade-in">
        <div className="page-header">
          <h1>Alerts & Analytics</h1>
          <p>Loading alert data...</p>
        </div>
      </div>
    )
  }

  const valuationMap: Record<string, { category: string; value: number; count: number }> = {}
  inventory.forEach((item) => {
    const cat = item.category || 'Other'
    if (!valuationMap[cat]) valuationMap[cat] = { category: cat, value: 0, count: 0 }
    valuationMap[cat].value += item.quantity * (item.base_price || 0)
    valuationMap[cat].count += 1
  })
  const valuationData = Object.values(valuationMap).sort((a, b) => b.value - a.value)
  const totalValuation = valuationData.reduce((s, v) => s + v.value, 0)

  const getDaysUntilExpiry = (date?: string | null) => getDaysUntil(date, nowMs)

  const formatCurrency = (val: number) => {
    if (val >= 1000000) return `EGP ${(val / 1000000).toFixed(2)}M`
    if (val >= 1000) return `EGP ${(val / 1000).toFixed(1)}K`
    return `EGP ${val.toLocaleString(undefined, { maximumFractionDigits: 0 })}`
  }

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <h1>Alerts & Analytics</h1>
        <p>Monitor stock levels, expiry dates, and inventory valuation</p>
      </div>

      {error && (
        <div className="error-banner">
          <span>{error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void fetchAlerts(true)}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      )}

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon red">
            <AlertTriangle size={22} />
          </div>
          <div className="stat-info">
            <h3>{alerts.lowStock.length}</h3>
            <p>Low Stock Items</p>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon yellow">
            <Clock size={22} />
          </div>
          <div className="stat-info">
            <h3>{alerts.expiring.length}</h3>
            <p>Expiring (90 days)</p>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon cyan">
            <DollarSign size={22} />
          </div>
          <div className="stat-info">
            <h3>{formatCurrency(totalValuation)}</h3>
            <p>Total Stock Value</p>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon green">
            <Package size={22} />
          </div>
          <div className="stat-info">
            <h3>{inventory.length}</h3>
            <p>Total SKUs</p>
          </div>
        </div>
      </div>

      <div className="filters-row" style={{ marginBottom: 'var(--space-lg)' }}>
        <button
          type="button"
          className={`filter-chip ${tab === 'lowstock' ? 'active' : ''}`}
          onClick={() => setTab('lowstock')}
        >
          Low Stock ({alerts.lowStock.length})
        </button>
        <button
          type="button"
          className={`filter-chip ${tab === 'expiry' ? 'active' : ''}`}
          onClick={() => setTab('expiry')}
        >
          Expiring Kits ({alerts.expiring.length})
        </button>
        <button
          type="button"
          className={`filter-chip ${tab === 'valuation' ? 'active' : ''}`}
          onClick={() => setTab('valuation')}
        >
          Stock Valuation
        </button>
      </div>

      {tab === 'lowstock' && (
        <div className="table-container animate-fade-in">
          {alerts.lowStock.length === 0 ? (
            <div className="empty-state">
              <Package size={48} />
              <h3>All items are well-stocked</h3>
              <p>No items have dropped below their reorder level</p>
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Code</th>
                  <th>Type</th>
                  <th>Current Qty</th>
                  <th>Reorder Level</th>
                  <th>Deficit</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {alerts.lowStock.map((item) => (
                  <tr key={item.id}>
                    <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{item.name}</td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', color: 'var(--text-accent)' }}>
                      {item.item_code}
                    </td>
                    <td>
                      <span className={`badge ${item.item_type === 'Instrument' ? 'badge-equipment' : 'badge-kit'}`}>
                        {item.item_type}
                      </span>
                    </td>
                    <td
                      style={{
                        fontWeight: 700,
                        color: item.quantity === 0 ? 'var(--status-danger)' : 'var(--status-warning)',
                      }}
                    >
                      {item.quantity}
                    </td>
                    <td>{item.reorder_level}</td>
                    <td>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--status-danger)' }}>
                        <ArrowDown size={14} /> {Math.max(0, item.reorder_level - item.quantity)}
                      </span>
                    </td>
                    <td>
                      {item.quantity === 0 ? (
                        <span className="badge badge-danger">OUT OF STOCK</span>
                      ) : (
                        <span className="badge badge-warning">LOW STOCK</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'expiry' && (
        <div className="table-container animate-fade-in">
          {alerts.expiring.length === 0 ? (
            <div className="empty-state">
              <Clock size={48} />
              <h3>No kits expiring soon</h3>
              <p>No inventory items will expire within the next 90 days</p>
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Code</th>
                  <th>Lot #</th>
                  <th>Qty</th>
                  <th>Expiry Date</th>
                  <th>Days Left</th>
                  <th>Urgency</th>
                </tr>
              </thead>
              <tbody>
                {alerts.expiring.map((item) => {
                  const days = getDaysUntilExpiry(item.expiry_date)
                  return (
                    <tr key={item.id}>
                      <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{item.name}</td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', color: 'var(--text-accent)' }}>
                        {item.item_code}
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>
                        {item.lot_number || '—'}
                      </td>
                      <td>{item.quantity}</td>
                      <td>{item.expiry_date}</td>
                      <td
                        style={{
                          fontWeight: 700,
                          color:
                            days !== null && days <= 30
                              ? 'var(--status-danger)'
                              : days !== null && days <= 60
                                ? 'var(--status-warning)'
                                : 'var(--status-info)',
                        }}
                      >
                        {days === null ? '—' : days <= 0 ? 'EXPIRED' : `${days} days`}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            days !== null && days <= 30
                              ? 'badge-danger'
                              : days !== null && days <= 60
                                ? 'badge-warning'
                                : 'badge-info'
                          }`}
                        >
                          {days !== null && days <= 0
                            ? 'EXPIRED'
                            : days !== null && days <= 30
                              ? 'CRITICAL'
                              : days !== null && days <= 60
                                ? 'WARNING'
                                : 'WATCH'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'valuation' && (
        <div className="animate-fade-in">
          <div className="grid-2">
            <div className="card">
              <h3 className="section-title">
                <TrendingDown size={18} /> Value by Category
              </h3>
              <div style={{ height: 300 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={valuationData}
                    margin={{ top: 10, right: 10, left: 10, bottom: 0 }}
                    layout="vertical"
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis
                      type="number"
                      tick={{ fill: '#6b7280', fontSize: 11 }}
                      axisLine={{ stroke: '#e5e7eb' }}
                      tickLine={false}
                      tickFormatter={(v) => formatCurrency(Number(v))}
                    />
                    <YAxis
                      type="category"
                      dataKey="category"
                      tick={{ fill: '#9ca3af', fontSize: 11 }}
                      axisLine={{ stroke: '#e5e7eb' }}
                      tickLine={false}
                      width={120}
                    />
                    <Tooltip
                      contentStyle={{
                        background: '#ffffff',
                        border: '1px solid #e5e7eb',
                        borderRadius: 10,
                        color: '#1b1b1b',
                        fontSize: 13,
                        boxShadow: '0 4px 14px rgba(0,0,0,0.08)',
                      }}
                      formatter={(val) => [`EGP ${Number(val).toLocaleString()}`, 'Value']}
                    />
                    <Bar dataKey="value" name="Stock Value" radius={[0, 6, 6, 0]}>
                      {valuationData.map((_, i) => (
                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card">
              <h3 className="section-title">
                <DollarSign size={18} /> Category Breakdown
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
                {valuationData.map((cat, i) => {
                  const pct = totalValuation > 0 ? (cat.value / totalValuation) * 100 : 0
                  return (
                    <div key={cat.category}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                        <span style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                          {cat.category}
                        </span>
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: '0.88rem',
                            color: CHART_COLORS[i % CHART_COLORS.length],
                          }}
                        >
                          {formatCurrency(cat.value)}
                        </span>
                      </div>
                      <div
                        style={{
                          height: 8,
                          background: 'var(--bg-tertiary)',
                          borderRadius: 'var(--radius-full)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            width: `${pct}%`,
                            background: `linear-gradient(90deg, ${CHART_COLORS[i % CHART_COLORS.length]}, ${
                              CHART_COLORS[(i + 1) % CHART_COLORS.length]
                            })`,
                            borderRadius: 'var(--radius-full)',
                            transition: 'width 0.8s ease-out',
                          }}
                        />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                          {cat.count} items
                        </span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                          {pct.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  )
                })}

                <div
                  style={{
                    marginTop: 'var(--space-sm)',
                    padding: 'var(--space-md)',
                    background: 'var(--bg-tertiary)',
                    borderRadius: 'var(--radius-md)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                    Total Inventory Value
                  </span>
                  <span style={{ fontWeight: 800, fontSize: '1.2rem', color: 'var(--primary-700)' }}>
                    {formatCurrency(totalValuation)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
