import React from 'react';
import { useNavigate } from 'react-router-dom';
import AdminShell from '../components/AdminShell';
import AppIcon from '../components/AppIcon';

export default function ComingSoon({
  title = 'Coming Soon',
  subtitle = 'This module is currently under development.',
  icon = 'clipboard',
  features = [],
}) {
  const navigate = useNavigate();

  return (
    <AdminShell title={title}>
      <div
        style={{
          maxWidth: '720px',
          margin: '32px auto',
          background: '#ffffff',
          border: '1px solid #d5e8eb',
          borderRadius: '20px',
          padding: '44px 32px',
          textAlign: 'center',
          boxShadow: '0 10px 28px rgba(14, 59, 67, 0.06)',
        }}
      >
        <div
          style={{
            width: '68px',
            height: '68px',
            margin: '0 auto 18px',
            borderRadius: '20px',
            background: 'linear-gradient(145deg, #e4f3f5 0%, #cce8ec 100%)',
            color: '#154d55',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <AppIcon name={icon} size={30} />
        </div>

        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '5px 12px',
            borderRadius: '999px',
            background: '#fef3c7',
            color: '#b45309',
            fontSize: '12px',
            fontWeight: 700,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
            marginBottom: '12px',
          }}
        >
          <AppIcon name="hourglass" size={13} />
          Under Development
        </span>

        <h2
          style={{
            margin: '0 0 8px',
            fontSize: '24px',
            fontWeight: 800,
            color: '#0e3b43',
          }}
        >
          {title}
        </h2>
        <p
          style={{
            margin: '0 auto 22px',
            maxWidth: '480px',
            fontSize: '14.5px',
            color: '#4f7279',
            lineHeight: 1.55,
          }}
        >
          {subtitle}
        </p>

        {features.length > 0 && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '10px',
              margin: '0 auto 26px',
              maxWidth: '560px',
              textAlign: 'left',
            }}
          >
            {features.map((f) => (
              <div
                key={f}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 13px',
                  borderRadius: '11px',
                  background: '#f4fafb',
                  border: '1px solid #d9ecef',
                  fontSize: '13px',
                  fontWeight: 600,
                  color: '#0e3b43',
                }}
              >
                <AppIcon name="check-circle" size={14} color="#154d55" />
                <span>{f}</span>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => navigate('/admin')}
          style={{
            padding: '11px 24px',
            border: 'none',
            borderRadius: '11px',
            background: 'linear-gradient(135deg, #0e3b43 0%, #1d6b74 100%)',
            color: '#ffffff',
            fontSize: '14px',
            fontWeight: 700,
            cursor: 'pointer',
            boxShadow: '0 6px 16px rgba(14, 59, 67, 0.2)',
          }}
        >
          Back to Admin Dashboard
        </button>
      </div>
    </AdminShell>
  );
}
