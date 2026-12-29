import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import API from '../api';
import AppIcon from './AppIcon';
import './AdminShell.css';

const Icon = ({ name, size = 18 }) => <AppIcon name={name} size={size} strokeWidth={1.85} />;

function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('user') || '{}');
  } catch {
    return {};
  }
}

export const ADMIN_PAGE_SECTIONS = [
  {
    title: 'Overview',
    items: [
      {
        path: '/admin',
        label: 'Admin Dashboard',
        icon: 'grid',
        subPages: [
          { id: 'menu', label: 'Menu' },
          { id: 'orders', label: 'Orders' },
          { id: 'add', label: 'Add Item' },
          { id: 'reports', label: 'Reports' },
          { id: 'feedback', label: 'Feedback' },
        ],
      },
      { path: '/admin-orders', label: 'Admin Orders', icon: 'briefcase' },
      { path: '/billing', label: 'Counter Billing', icon: 'receipt' },
    ],
  },
  {
    title: 'Subsidy & Pre-orders',
    items: [
      {
        path: '/meal-plans',
        label: 'Meal Plans',
        icon: 'utensils',
        subPages: [
          { id: 'active', label: 'Active Plans' },
          { id: 'create', label: 'Create Plan' },
          { id: 'subscribers', label: 'Subscribers' },
          { id: 'wallet', label: 'Wallet Overview' },
          { id: 'floors', label: 'Floors' },
          { id: 'reports', label: 'Reports' },
        ],
      },
      { path: '/preorder-groups', label: 'Pre-order Groups', icon: 'box' },
      { path: '/slots', label: 'Pickup Slots', icon: 'clock' },
    ],
  },
  {
    title: 'Operations',
    items: [
      { path: '/kitchen', label: 'Kitchen Display', icon: 'flame' },
      { path: '/meal-plan-kitchen', label: 'Meal Plan Scan', icon: 'qr' },
      { path: '/tv', label: 'TV Status Board', icon: 'tv' },
    ],
  },
  {
    title: 'Catalog & Users',
    items: [
      { path: '/quantity-control', label: 'Quantity Control', icon: 'layers' },
      {
        path: '/inventory',
        label: 'Inventory',
        icon: 'clipboard',
        subPages: [
          { id: 'stock', label: 'Stock Remaining' },
          { id: 'purchases', label: 'Weekly Purchases' },
          { id: 'usage', label: 'Food Preparing' },
          { id: 'recipes', label: 'Recipes' },
          { id: 'links', label: 'Menu Links' },
          { id: 'summary', label: 'Expense Summary' },
          { id: 'insights', label: 'Profit & Loss' },
        ],
      },
      {
        path: '/payroll',
        label: 'Payroll',
        icon: 'wallet',
        subPages: [
          { id: 'employees', label: 'Staff & ID QR' },
          { id: 'attendance', label: 'Attendance & Scanner' },
          { id: 'ot', label: 'OT Approvals' },
          { id: 'advances', label: 'Advances' },
          { id: 'salary', label: 'Salary & Payslips' },
        ],
      },
      { path: '/customers', label: 'Customers', icon: 'users' },
      { path: '/roles', label: 'Role Management', icon: 'shield', superAdminOnly: true },
      { path: '/admin-tickets', label: 'Support Tickets', icon: 'message' },
    ],
  },
];

export const ASSIGNABLE_ADMIN_SECTIONS = ADMIN_PAGE_SECTIONS.map((sec) => ({
  ...sec,
  items: sec.items.filter((it) => !it.superAdminOnly),
}));

export const ASSIGNABLE_ADMIN_PAGES = ASSIGNABLE_ADMIN_SECTIONS.flatMap((sec) => sec.items);

export function getAllowedPages(user) {
  if (isSuperAdminUser(user)) return ['*'];
  if (Array.isArray(user?.allowed_pages) && user.allowed_pages.length > 0) {
    return user.allowed_pages;
  }
  return ['/admin-orders'];
}

export function canAccessAdminPage(user, path) {
  if (user?.role !== 'admin') return false;
  if (isSuperAdminUser(user)) return true;
  if (path === '/roles') return false;
  const pages = getAllowedPages(user);
  if (pages.includes('*') || pages.includes(path)) return true;
  const prefix = `${path}:`;
  return pages.some((p) => String(p).startsWith(prefix));
}

export function canAccessSubPage(user, path, subId) {
  if (user?.role !== 'admin') return false;
  if (isSuperAdminUser(user)) return true;
  const pages = getAllowedPages(user);
  return pages.includes('*') || pages.includes(path) || pages.includes(`${path}:${subId}`);
}

export function firstAllowedSubPage(user, path, defaultTab) {
  const def = ASSIGNABLE_ADMIN_PAGES.find((p) => p.path === path);
  if (!def?.subPages || def.subPages.length === 0) return defaultTab;
  if (canAccessSubPage(user, path, defaultTab)) return defaultTab;
  const first = def.subPages.find((sp) => canAccessSubPage(user, path, sp.id));
  return first ? first.id : defaultTab;
}

export function getStoredAdminUser() {
  return getStoredUser();
}

export function firstAllowedAdminPath(user) {
  if (isSuperAdminUser(user)) return '/admin';
  const pages = getAllowedPages(user);
  if (pages.includes('*')) return '/admin';
  const first = pages[0] || '/admin-orders';
  return String(first).split(':')[0] || '/admin-orders';
}

export function isSuperAdminUser(user) {
  return Boolean(
    user?.role === 'admin' && (
      user?.is_super_admin === true ||
      Number(user?.id) === 24 ||
      String(user?.email || '').toLowerCase() === 'admin@pavincafeteria.com'
    )
  );
}

/**
 * Executive Pavin Cafeteria Admin Shell — seamless dark-teal sidebar + frosted glass header.
 */
export default function AdminShell({
  title,
  headerRight = null,
  flush = false,
  children,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState(() => getStoredUser());
  const isSuperAdmin = isSuperAdminUser(user);
  const lastMeSyncRef = useRef(0);

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Live permission sync so granted/revoked pages take effect immediately without re-login.
  useEffect(() => {
    const syncPermissions = () => {
      if (!localStorage.getItem('token')) return;
      const now = Date.now();
      if (now - lastMeSyncRef.current < 15000) return;
      lastMeSyncRef.current = now;
      API.get('/auth/me')
        .then((res) => {
          const fresh = res.data;
          if (!fresh || !fresh.id) return;
          localStorage.setItem('user', JSON.stringify(fresh));
          setUser(fresh);
          if (fresh.role === 'admin' && !isSuperAdminUser(fresh)) {
            if (!canAccessAdminPage(fresh, location.pathname)) {
              navigate(firstAllowedAdminPath(fresh), { replace: true });
            }
          }
        })
        .catch(() => {});
    };
    syncPermissions();
    window.addEventListener('focus', syncPermissions);
    return () => window.removeEventListener('focus', syncPermissions);
  }, [location.pathname, navigate]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const sections = isSuperAdmin
    ? ADMIN_PAGE_SECTIONS
    : ADMIN_PAGE_SECTIONS
        .map((sec) => ({
          ...sec,
          items: sec.items.filter((it) => !it.superAdminOnly && canAccessAdminPage(user, it.path)),
        }))
        .filter((sec) => sec.items.length > 0);

  const handleMenuToggle = () => {
    if (window.innerWidth <= 960) setMobileOpen((prev) => !prev);
    else setCollapsed((prev) => !prev);
  };

  const handleLogout = () => {
    setMobileOpen(false);
    localStorage.clear();
    navigate('/login');
  };

  const initials = (user?.name || 'Admin')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'A';

  const todayLabel = new Date().toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  });

  return (
    <div className="as-layout">
      <div
        className={`as-backdrop ${mobileOpen ? 'is-visible' : ''}`}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      <aside
        className={`as-sidebar ${collapsed ? 'is-collapsed' : ''} ${mobileOpen ? 'is-mobile-open' : ''}`}
        aria-label="Admin navigation"
      >
        <div className="as-brand">
          <div className="as-logo-wrap">
            <img src="/sorgavasal-logo.jpg" alt="Sorgavasal" className="as-logo-img" />
          </div>
          <div className="as-brand-text">
            <p className="as-brand-title">Pavin Cafeteria</p>
            <span className="as-role-chip">
              <span className="as-role-dot" />
              {isSuperAdmin ? 'Super Admin' : 'Admin'}
            </span>
          </div>
          <button
            type="button"
            className="as-drawer-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <Icon name="close" size={16} />
          </button>
        </div>

        <nav className="as-nav-scroll">
          {sections.map((sec) => (
            <div key={sec.title} className="as-section">
              <p className="as-section-title">{sec.title}</p>
              {sec.items.map((item) => {
                const active = location.pathname === item.path;
                return (
                  <button
                    key={item.path}
                    type="button"
                    title={collapsed ? item.label : undefined}
                    className={`as-nav-item ${active ? 'is-active' : ''}`}
                    onClick={() => {
                      setMobileOpen(false);
                      if (!active) navigate(item.path);
                    }}
                  >
                    <span className="as-nav-icon">
                      <Icon name={item.icon} size={17} />
                    </span>
                    <span className="as-nav-label">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="as-sidebar-footer">
          <div className="as-user-card">
            <div className="as-avatar" aria-hidden="true">{initials}</div>
            <div className="as-user-meta">
              <div className="as-user-name">{user?.name || 'Admin'}</div>
              <div className="as-user-email">{user?.email || (isSuperAdmin ? 'Super Admin' : 'Admin')}</div>
            </div>
          </div>
          <button type="button" className="as-logout-btn" onClick={handleLogout} title="Log Out">
            <Icon name="logout" size={16} />
            <span className="as-logout-text">Sign out</span>
          </button>
        </div>
      </aside>

      <div className="as-main-col">
        <header className="as-header">
          <div className="as-header-left">
            <button
              type="button"
              className="as-menu-btn"
              onClick={handleMenuToggle}
              aria-label="Toggle navigation sidebar"
              title="Toggle sidebar"
            >
              <Icon name="sidebar" size={17} />
            </button>
            <div className="as-header-title-wrap">
              <span className="as-crumb-root">Pavin</span>
              <span className="as-crumb-sep" aria-hidden="true">/</span>
              <h1 className="as-header-title">{title}</h1>
            </div>
          </div>

          <div className="as-header-right">
            {headerRight}
            <span className="as-date-pill">
              <Icon name="calendar" size={13} />
              {todayLabel}
            </span>
            <button type="button" className="as-header-logout" onClick={handleLogout} title="Sign out">
              <Icon name="logout" size={15} />
              <span className="as-header-logout-text">Sign out</span>
            </button>
          </div>
        </header>

        <div className={`as-content ${flush ? 'is-flush' : ''}`}>{children}</div>
      </div>
    </div>
  );
}
