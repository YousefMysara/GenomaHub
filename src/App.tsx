import { Suspense, lazy, useState } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { Menu } from 'lucide-react'
import Sidebar from './components/Sidebar'
import ErrorBoundary from './components/ErrorBoundary'
import { ToastProvider } from './contexts/ToastContext'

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

function PageLoader() {
  return (
    <div style={{ padding: 'var(--space-2xl)', textAlign: 'center', color: 'var(--text-tertiary)' }}>
      Loading module...
    </div>
  )
}

export default function App() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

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
          <div style={{ width: 40 }} />
        </header>

        {mobileOpen && (
          <div className="sidebar-backdrop" onClick={() => setMobileOpen(false)} />
        )}

        <Sidebar
          collapsed={collapsed}
          onToggle={() => setCollapsed(!collapsed)}
          mobileOpen={mobileOpen}
          onMobileClose={() => setMobileOpen(false)}
        />

        <main className={`main-content ${collapsed ? 'collapsed' : ''}`}>
          <ErrorBoundary>
            <Suspense fallback={<PageLoader />}>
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
      </div>
    </ToastProvider>
  )
}
