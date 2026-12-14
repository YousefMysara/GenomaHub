import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bell,
  Building2,
  FileText,
  LayoutDashboard,
  Package,
  Receipt,
  Search,
  Settings,
  Target,
  Warehouse,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useDebounce } from '../hooks/useDebounce'

interface CommandItem {
  id: string
  group: 'Pages' | 'Products' | 'Organizations' | 'Quotations' | 'Invoices' | 'Deals'
  title: string
  subtitle?: string
  path: string
  state?: Record<string, unknown>
}

const STATIC_PAGES: CommandItem[] = [
  { id: 'pg-dash', group: 'Pages', title: 'Dashboard', subtitle: 'KPIs & analytics', path: '/' },
  { id: 'pg-cat', group: 'Pages', title: 'Product Catalog', subtitle: 'Equipment & consumables', path: '/catalog' },
  { id: 'pg-inv', group: 'Pages', title: 'Inventory Management', subtitle: 'Batches, lots & serials', path: '/inventory' },
  { id: 'pg-quotes', group: 'Pages', title: 'Quotations', subtitle: 'Proposals & PDF quotes', path: '/quotations' },
  { id: 'pg-invs', group: 'Pages', title: 'Invoices', subtitle: 'Billing & stock deduction', path: '/invoices' },
  { id: 'pg-pipe', group: 'Pages', title: 'Sales Pipeline', subtitle: 'Kanban & deal tracking', path: '/sales-pipeline' },
  { id: 'pg-orgs', group: 'Pages', title: 'Organizations', subtitle: 'Hospitals, labs & contacts', path: '/organizations' },
  { id: 'pg-alerts', group: 'Pages', title: 'Alerts & Analytics', subtitle: 'Low stock & expiry warnings', path: '/alerts' },
  { id: 'pg-set', group: 'Pages', title: 'Settings', subtitle: 'Brands, pipeline stages & FX', path: '/settings' },
]

function getGroupIcon(group: CommandItem['group']) {
  switch (group) {
    case 'Products':
      return <Package size={15} />
    case 'Organizations':
      return <Building2 size={15} />
    case 'Quotations':
      return <FileText size={15} />
    case 'Invoices':
      return <Receipt size={15} />
    case 'Deals':
      return <Target size={15} />
    default:
      return <LayoutDashboard size={15} />
  }
}

function getPageIcon(path: string) {
  if (path === '/catalog') return <Package size={15} />
  if (path === '/inventory') return <Warehouse size={15} />
  if (path === '/quotations') return <FileText size={15} />
  if (path === '/invoices') return <Receipt size={15} />
  if (path === '/sales-pipeline') return <Target size={15} />
  if (path === '/organizations') return <Building2 size={15} />
  if (path === '/alerts') return <Bell size={15} />
  if (path === '/settings') return <Settings size={15} />
  return <LayoutDashboard size={15} />
}

interface CommandPaletteProps {
  isOpen: boolean
  onClose: () => void
}

export default function CommandPalette({ isOpen, onClose }: CommandPaletteProps) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const debouncedQuery = useDebounce(query, 180)
  const [remoteItems, setRemoteItems] = useState<CommandItem[]>([])
  const [searching, setSearching] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!isOpen) return
    inputRef.current?.focus()
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const q = debouncedQuery.trim()
    if (q.length < 2) return

    let cancelled = false
    void Promise.resolve().then(async () => {
      setSearching(true)
      const [prodRes, orgRes, quoteRes, invRes, leadRes] = await Promise.all([
        supabase
          .from('products')
          .select('id, name, item_code')
          .or(`name.ilike.%${q}%,item_code.ilike.%${q}%`)
          .limit(4),
        supabase.from('clients').select('id, name, type').ilike('name', `%${q}%`).limit(4),
        supabase
          .from('quotations')
          .select('id, quote_number, status')
          .ilike('quote_number', `%${q}%`)
          .limit(4),
        supabase
          .from('invoices')
          .select('id, invoice_number, status, total_amount, created_at, client_id')
          .ilike('invoice_number', `%${q}%`)
          .limit(4),
        supabase.from('leads').select('id, title, status').ilike('title', `%${q}%`).limit(4),
      ])

      if (cancelled) return

      const next: CommandItem[] = [
        ...((prodRes.data || []) as Array<{ id: string; name: string; item_code: string }>).map(
          (p) => ({
            id: `prod-${p.id}`,
            group: 'Products' as const,
            title: p.name,
            subtitle: p.item_code,
            path: `/catalog/${p.id}`,
          })
        ),
        ...((orgRes.data || []) as Array<{ id: string; name: string; type: string }>).map((o) => ({
          id: `org-${o.id}`,
          group: 'Organizations' as const,
          title: o.name,
          subtitle: o.type,
          path: `/organizations/${o.id}`,
        })),
        ...((quoteRes.data || []) as Array<{ id: string; quote_number: string; status: string }>).map(
          (qt) => ({
            id: `qt-${qt.id}`,
            group: 'Quotations' as const,
            title: qt.quote_number,
            subtitle: qt.status,
            path: '/quotations',
            state: { openQuote: qt },
          })
        ),
        ...(
          (invRes.data || []) as Array<{
            id: string
            invoice_number: string
            status: string
            total_amount: number
            created_at: string
            client_id?: string | null
          }>
        ).map((inv) => ({
          id: `inv-${inv.id}`,
          group: 'Invoices' as const,
          title: inv.invoice_number,
          subtitle: `${inv.status} · EGP ${(inv.total_amount || 0).toLocaleString()}`,
          path: '/invoices',
          state: { openInvoice: inv },
        })),
        ...((leadRes.data || []) as Array<{ id: string; title: string; status: string }>).map(
          (l) => ({
            id: `lead-${l.id}`,
            group: 'Deals' as const,
            title: l.title,
            subtitle: l.status,
            path: '/sales-pipeline',
          })
        ),
      ]
      setRemoteItems(next)
      setActiveIndex(0)
      setSearching(false)
    })

    return () => {
      cancelled = true
    }
  }, [isOpen, debouncedQuery])

  const items = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matchingPages = !q
      ? STATIC_PAGES
      : STATIC_PAGES.filter(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            (p.subtitle && p.subtitle.toLowerCase().includes(q))
        )
    if (debouncedQuery.trim().length < 2) return matchingPages
    return [...matchingPages, ...remoteItems]
  }, [query, debouncedQuery, remoteItems])

  if (!isOpen) return null

  const selectItem = (item: CommandItem) => {
    onClose()
    navigate(item.path, item.state ? { state: item.state } : undefined)
  }

  return (
    <div className="cmd-overlay" onClick={onClose}>
      <div
        className="cmd-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Quick navigation and search"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            onClose()
          } else if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0))
          } else if (e.key === 'Enter' && items[activeIndex]) {
            e.preventDefault()
            selectItem(items[activeIndex])
          }
        }}
      >
        <div className="cmd-input-wrap">
          <Search size={18} style={{ color: 'var(--text-tertiary)' }} />
          <input
            ref={inputRef}
            placeholder="Jump to a page or search products, orgs, quotes, invoices..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActiveIndex(0)
            }}
          />
          <span className="sidebar-kbd">ESC</span>
        </div>

        <div className="cmd-results">
          {searching && (
            <div style={{ padding: '8px 12px', fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>
              Searching records...
            </div>
          )}
          {items.length === 0 ? (
            <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '0.88rem' }}>
              No matching pages or records.
            </div>
          ) : (
            items.map((item, idx) => {
              const prevGroup = idx > 0 ? items[idx - 1].group : null
              const showHeader = item.group !== prevGroup
              return (
                <div key={item.id}>
                  {showHeader && <div className="cmd-section-label">{item.group}</div>}
                  <button
                    type="button"
                    className={`cmd-item ${idx === activeIndex ? 'active' : ''}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectItem(item)}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ color: 'var(--text-tertiary)', display: 'inline-flex' }}>
                        {item.group === 'Pages' ? getPageIcon(item.path) : getGroupIcon(item.group)}
                      </span>
                      <span style={{ fontWeight: 500 }}>{item.title}</span>
                    </span>
                    {item.subtitle && <span className="cmd-item-sub">{item.subtitle}</span>}
                  </button>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
