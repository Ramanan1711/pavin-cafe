import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import './AdminShell.css';

const Icon = ({ name, size = 18 }) => {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '1.85',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };
  switch (name) {
    case 'grid':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7" height="7" rx="1.75" />
          <rect x="14" y="3" width="7" height="7" rx="1.75" />
          <rect x="3" y="14" width="7" height="7" rx="1.75" />
          <rect x="14" y="14" width="7" height="7" rx="1.75" />
        </svg>
      );
    case 'briefcase':
      return (
        <svg {...props}>
          <rect x="2" y="7" width="20" height="14" rx="2" />
          <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
          <path d="M2 13h20" />
        </svg>
      );
    case 'receipt':
      return (
        <svg {...props}>
          <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
          <path d="M8 7h8M8 11h8M8 15h5" />
        </svg>
      );
    case 'utensils':
      return (
        <svg {...props}>
          <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
          <path d="M7 2v20" />
          <path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
        </svg>
      );
    case 'box':
      return (
        <svg {...props}>
          <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
          <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
        </svg>
      );
    case 'clock':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
    case 'flame':
      return (
        <svg {...props}>
          <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
        </svg>
      );
    case 'qr':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="6" height="6" rx="1" />
          <rect x="15" y="3" width="6" height="6" rx="1" />
          <rect x="3" y="15" width="6" height="6" rx="1" />
          <path d="M15 15h2v2h-2zM19 15h2v2h-2zM15 19h2v2h-2zM19 19h2v2h-2z" />
        </svg>
      );
    case 'tv':
      return (
        <svg {...props}>
          <rect x="2" y="7" width="20" height="14" rx="2" />
          <path d="m17 2-5 5-5-5" />
        </svg>
      );
    case 'layers':
      return (
        <svg {...props}>
          <path d="m12 2 9 5-9 5-9-5 9-5Z" />
          <path d="m3 12 9 5 9-5" />
          <path d="m3 17 9 5 9-5" />
        </svg>
      );
    case 'users':
      return (
        <svg {...props}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case 'shield':
      return (
        <svg {...props}>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case 'sidebar':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="18" height="18" rx="2.5" />
          <line x1="9" y1="3" x2="9" y2="21" />
        </svg>
      );
    case 'close':
      return (
        <svg {...props}>
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      );
    case 'logout':
      return (
        <svg {...props}>
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        </svg>
      );
    case 'calendar':
      return (
        <svg {...props}>
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      );
    case 'message':
      return (
        <svg {...props}>
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      );
    default:
      return null;
  }
};

function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('user') || '{}');
  } catch {
    return {};
  }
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
  const user = getStoredUser();
  const isSuperAdmin = isSuperAdminUser(user);

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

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
    ? [
        {
          title: 'Overview',
          items: [
            { path: '/admin', label: 'Admin Dashboard', icon: 'grid' },
            { path: '/admin-orders', label: 'Admin Orders', icon: 'briefcase' },
            { path: '/billing', label: 'Counter Billing', icon: 'receipt' },
          ],
        },
        {
          title: 'Subsidy & Pre-orders',
          items: [
            { path: '/meal-plans', label: 'Meal Plans', icon: 'utensils' },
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
            { path: '/customers', label: 'Customers', icon: 'users' },
            { path: '/roles', label: 'Role Management', icon: 'shield' },
            { path: '/admin-tickets', label: 'Support Tickets', icon: 'message' },
          ],
        },
      ]
    : [
        {
          title: 'Orders',
          items: [{ path: '/admin-orders', label: 'Admin Orders', icon: 'briefcase' }],
        },
      ];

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
