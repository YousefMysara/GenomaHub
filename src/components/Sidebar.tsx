import { NavLink, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Package,
  Warehouse,
  FileText,
  Users,
  Bell,
  ChevronLeft,
  ChevronRight,
  Receipt,
  Target,
  Search,
  Settings as SettingsIcon,
  type LucideIcon,
} from 'lucide-react'

interface NavItem {
  path: string
  icon: LucideIcon
  label: string
}

const navItems: NavItem[] = [
  { path: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { path: '/catalog', icon: Package, label: 'Catalog' },
  { path: '/inventory', icon: Warehouse, label: 'Inventory' },
  { path: '/quotations', icon: FileText, label: 'Quotations' },
  { path: '/invoices', icon: Receipt, label: 'Invoices' },
  { path: '/sales-pipeline', icon: Target, label: 'Sales Pipeline' },
  { path: '/organizations', icon: Users, label: 'Organizations' },
  { path: '/alerts', icon: Bell, label: 'Alerts' },
  { path: '/settings', icon: SettingsIcon, label: 'Settings' },
]

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
  mobileOpen: boolean
  onMobileClose?: () => void
  onOpenCommandPalette?: () => void
  alertCount?: number
}

export default function Sidebar({
  collapsed,
  onToggle,
  mobileOpen,
  onMobileClose,
  onOpenCommandPalette,
  alertCount = 0,
}: SidebarProps) {
  const location = useLocation()

  return (
    <aside
      className={`sidebar ${collapsed ? 'sidebar-collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}
      aria-label="Primary navigation"
    >
      <div className="sidebar-header">
        <div className="sidebar-logo">
          <img
            className="logo-full"
            src="https://ewrkclcpbhysgnvmnkrt.supabase.co/storage/v1/object/public/site-media/GENOMA_Logo_Wide.png"
            alt="GENOMA"
          />
          <img
            className="logo-icon-only"
            src="https://ewrkclcpbhysgnvmnkrt.supabase.co/storage/v1/object/public/site-media/GENOMA_Icon.png"
            alt="GENOMA"
          />
        </div>
      </div>

      {onOpenCommandPalette && (
        <button
          type="button"
          className="sidebar-quick-search"
          onClick={onOpenCommandPalette}
          title="Quick Jump & Search (Ctrl+K)"
          aria-label="Quick Jump and Search"
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Search size={15} aria-hidden="true" />
            <span className="sidebar-quick-search-label">Quick Search...</span>
          </span>
          <span className="sidebar-kbd">Ctrl+K</span>
        </button>
      )}

      <nav className="sidebar-nav">
        {navItems.map((item) => {
          const Icon = item.icon
          const isActive =
            item.path === '/'
              ? location.pathname === '/'
              : location.pathname === item.path || location.pathname.startsWith(`${item.path}/`)

          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              className={`nav-item ${isActive ? 'active' : ''}`}
              title={item.label}
              onClick={() => onMobileClose?.()}
            >
              <Icon size={20} className="nav-item-icon" aria-hidden="true" />
              <span className="nav-item-text">{item.label}</span>
              {item.path === '/alerts' && alertCount > 0 && (
                <span className="nav-badge" aria-label={`${alertCount} active alerts`}>
                  {alertCount > 99 ? '99+' : alertCount}
                </span>
              )}
              {isActive && <div className="nav-indicator" />}
            </NavLink>
          )
        })}
      </nav>

      <button
        type="button"
        className="sidebar-toggle"
        onClick={onToggle}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
      </button>
    </aside>
  )
}
