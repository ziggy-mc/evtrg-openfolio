import { useEffect, useState } from 'react';
import { Layers, LogOut, Settings, UserRound, Menu, X, BookOpen } from 'lucide-react';
import { type Account } from '../cloud';
import { ActionMenu } from './ActionMenu';
export function GlobalNavigation({
  account,
  loading,
  guest,
  compact = false,
  name = 'Openfolio',
  navigate,
  logout,
  discord,
}: {
  account?: Account;
  loading: boolean;
  guest: boolean;
  compact?: boolean;
  name?: string;
  navigate: (to: string) => void;
  logout: () => void;
  discord: boolean;
}) {
  const [menu, setMenu] = useState(false),
    [avatarFailed, setAvatarFailed] = useState(false);
  useEffect(() => setAvatarFailed(false), [account?.avatarUrl]);
  const link = (to: string, label: string, className = '') => (
    <a
      href={to}
      className={className}
      onClick={(e) => {
        if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
          e.preventDefault();
          setMenu(false);
          navigate(to);
        }
      }}
    >
      {label}
    </a>
  );
  return (
    <header className={`site-header global-navigation ${compact ? 'compact' : ''}`}>
      <a
        href="/"
        className="brand"
        aria-label={`${name} home`}
        onClick={(e) => {
          if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
            e.preventDefault();
            navigate('/');
          }
        }}
      >
        <span className="brand-symbol">
          <Layers size={19} />
        </span>
        {name}
      </a>
      <nav aria-label="Global navigation" className={menu ? 'open' : ''}>
        {link('/features', 'Features')}
        {link('/templates', 'Templates')}
        {link('/docs', 'Documentation')}
      </nav>
      <div className="header-actions">
        {loading ? (
          <span className="session-loading" role="status" aria-label="Checking session">
            Checking session…
          </span>
        ) : (
          <>
            {(guest || account) &&
              !compact &&
              link('/dashboard', 'Dashboard', 'button outline small dashboard-shortcut')}
            {account ? (
              <ActionMenu
                label={`Account menu for ${account.name}`}
                className="account-menu"
                trigger={
                  <span className="account-avatar">
                    {account.avatarUrl && !avatarFailed ? (
                      <img
                        src={account.avatarUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarFailed(true)}
                      />
                    ) : (
                      <UserRound size={19} />
                    )}
                  </span>
                }
              >
                <span className="menu-identity">{account.name}</span>
                <a
                  role="menuitem"
                  href="/account"
                  onClick={(e) => {
                    if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      navigate('/account');
                    }
                  }}
                >
                  <Settings size={16} />
                  Account Settings
                </a>
                <button role="menuitem" onClick={logout}>
                  <LogOut size={16} />
                  Log Out
                </button>
              </ActionMenu>
            ) : guest ? (
              <a
                className="button dark small"
                href={discord ? '/api/auth/discord' : undefined}
                aria-disabled={!discord}
                title={!discord ? 'Discord sign-in is unavailable on this instance' : undefined}
              >
                Sign In
              </a>
            ) : (
              link('/signin', 'Start Building', 'button dark small')
            )}
          </>
        )}
        <button
          className="icon-button mobile-menu"
          aria-label="Toggle navigation"
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          {menu ? <X size={18} /> : <Menu size={18} />}
        </button>
      </div>
      {compact && (
        <a
          href="/docs"
          className="compact-docs"
          onClick={(e) => {
            if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
              e.preventDefault();
              navigate('/docs');
            }
          }}
        >
          <BookOpen size={15} />
          Docs
        </a>
      )}
    </header>
  );
}
