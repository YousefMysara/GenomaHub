import { Suspense, lazy, useEffect, useState } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { Menu, Search } from 'lucide-react'
import Sidebar from './components/Sidebar'
import ErrorBoundary from './components/ErrorBoundary'
import CommandPalette from './components/CommandPalette'
import { DashboardSkeleton } from './components/Skeleton'
import { ToastProvider } from './contexts/ToastContext'
import { supabase } from './lib/supabase'

const Dashboard = lazy(() => import('./pages/Dashboard'))
const Catalog = lazy(() => import('./pages/Catalog'))
const Inventory = lazy(() => import('./pages/Inventory'))
const ProductDetails = lazy(() => import('./pages/ProductDetails'))
const Quotations = lazy(() => import('./pages/Quotations'))
const Organizations = lazy(() => import('./pages/Organizations'))
const OrganizationDetails = lazy(() => import('./pages/OrganizationDetails'))
const Alerts = lazy(() => import('./pages/Alerts'))
const Invoices = lazy(() => import('./pages/Invoices'))
const SalesPipeline = lazy(() => import('./pages/SalesPipeline'))
const Settings = lazy(() => import('./pages/Settings'))

const PAGE_TITLES: Array<{ prefix: string; title: string }> = [
  { prefix: '/catalog', title: 'Catalog' },
  { prefix: '/inventory', title: 'Inventory' },
  { prefix: '/quotations', title: 'Quotations' },
  { prefix: '/invoices', title: 'Invoices' },
  { prefix: '/sales-pipeline', title: 'Sales Pipeline' },
  { prefix: '/organizations', title: 'Organizations' },
  { prefix: '/alerts', title: 'Alerts & Analytics' },
  { prefix: '/settings', title: 'Settings' },
]

export default function App() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [cmdOpen, setCmdOpen] = useState(false)
  const [alertCount, setAlertCount] = useState(0)
  const location = useLocation()

  // Update browser tab title on route change
  useEffect(() => {
    const matched = PAGE_TITLES.find(
      (entry) =>
        location.pathname === entry.prefix || location.pathname.startsWith(`${entry.prefix}/`)
    )
    document.title = matched
      ? `${matched.title} — GENOMA`
      : 'Dashboard — GENOMA'
  }, [location.pathname])

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen((prev) => !prev)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Fetch active alert count for sidebar badge
  useEffect(() => {
    let cancelled = false
    supabase
      .from('v_critical_alerts')
      .select('*', { count: 'exact', head: true })
      .then(({ count }) => {
        if (!cancelled && typeof count === 'number') setAlertCount(count)
      })
    return () => {
      cancelled = true
    }
  }, [location.pathname])

  return (
    <ToastProvider>
      <div className="app-layout">
        <header className="mobile-header">
          <button
            type="button"
            className="mobile-menu-btn"
            onClick={() => setMobileOpen(true)}
            title="Open Menu"
            aria-label="Open navigation menu"
          >
            <Menu size={22} />
          </button>
          <div className="mobile-logo">
            <img
              src="https://ewrkclcpbhysgnvmnkrt.supabase.co/storage/v1/object/public/site-media/GENOMA_Logo_Wide.png"
              alt="GENOMA"
              style={{ height: '32px', objectFit: 'contain' }}
            />
          </div>
          <button
            type="button"
            className="mobile-menu-btn"
            onClick={() => setCmdOpen(true)}
            title="Quick Search (Ctrl+K)"
            aria-label="Open quick search"
          >
            <Search size={19} />
          </button>
        </header>

        {mobileOpen && (
          <div className="sidebar-backdrop" onClick={() => setMobileOpen(false)} />
        )}

        <Sidebar
          collapsed={collapsed}
          onToggle={() => setCollapsed(!collapsed)}
          mobileOpen={mobileOpen}
          onMobileClose={() => setMobileOpen(false)}
          onOpenCommandPalette={() => setCmdOpen(true)}
          alertCount={alertCount}
        />

        <main className={`main-content ${collapsed ? 'collapsed' : ''}`}>
          <ErrorBoundary>
            <Suspense fallback={<DashboardSkeleton />}>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/catalog" element={<Catalog />} />
                <Route path="/catalog/:id" element={<ProductDetails />} />
                <Route path="/inventory" element={<Inventory />} />
                <Route path="/quotations" element={<Quotations />} />
                <Route path="/organizations" element={<Organizations />} />
                <Route path="/organizations/:id" element={<OrganizationDetails />} />
                <Route path="/alerts" element={<Alerts />} />
                <Route path="/invoices" element={<Invoices />} />
                <Route path="/sales-pipeline" element={<SalesPipeline />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </main>

        <CommandPalette key={cmdOpen ? 'cmd-open' : 'cmd-closed'} isOpen={cmdOpen} onClose={() => setCmdOpen(false)} />
      </div>
    </ToastProvider>
  )
}
