import { ProjectCreationDialog } from './components/ProjectCreationDialog';
import { createTypedProject } from '../../../packages/shared/src/projects';
import type { ProjectType } from '../../../packages/shared/src/schema';
import { registerSW } from 'virtual:pwa-register';
import { flushProject } from './flush';
import { GlobalNavigation } from './components/GlobalNavigation';
import { LocalProjectCard } from './components/LocalProjectCard';
import { CloudProjects } from './components/CloudProjects';
import { startAutoSync } from './sync';
import { Notifications, type Notice } from './components/Notifications';
import { appBuild } from './build';
import { announceAccountChange } from './private-preview';
import React, { Suspense, lazy, useEffect, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUpRight,
  ArrowRight,
  Download,
  Plus,
  Upload,
  Layers,
  Leaf,
  X,
  Trash2,
  Cloud,
  HardDrive,
  ExternalLink,
  Check,
  ShieldCheck,
  Code2,
  ChevronRight,
  LogOut,
} from 'lucide-react';
import { templateLibrary } from '../../../packages/shared/src/templates';
import { branding } from '../../../packages/shared/src/branding';
import { newProject, type LocalProject } from '../../../packages/shared/src/schema';
import { renderProject } from '../../../packages/shared/src/render';
import * as storage from './storage';
import { api, type Account, type ServerConfig, pullProject, CloudError } from './cloud';
import { importProject } from './archive';
import { readableBytes } from './actions';
import './style.css';
const Editor = lazy(() => import('./Editor'));
const PrivatePreviewPage = lazy(() => import('./components/PrivatePreviewPage'));
class Boundary extends React.Component<{ children: React.ReactNode }, { error: string }> {
  state = { error: '' };
  static getDerivedStateFromError(error: Error) {
    return { error: error.message };
  }
  render() {
    return this.state.error ? (
      <main id="main-content" tabIndex={-1} className="document">
        <h1>Something interrupted the builder.</h1>
        <p>{this.state.error}</p>
        <p>
          Your saved local projects stay in this browser. Reload to reopen them. Browser storage
          must be enabled.
        </p>
        <button onClick={() => location.reload()}>Reload</button>
      </main>
    ) : (
      this.props.children
    );
  }
}
function App() {
  const [path, setPath] = useState(location.pathname),
    [authLoading, setAuthLoading] = useState(true),
    [guest, setGuest] = useState(() => {
      try {
        return localStorage.getItem('openfolio-guest') === 'true';
      } catch {
        return false;
      }
    }),
    [message, setMessage] = useState<Notice>(),
    [projects, setProjects] = useState<LocalProject[]>([]),
    [account, setAccount] = useState<Account>(),
    [server, setServer] = useState<ServerConfig>(),
    [busy, setBusy] = useState(false),
    [storageWarning, setStorageWarning] = useState(false),
    [updateReady, setUpdateReady] = useState(false);
  const [creation, setCreation] = useState<{ preset?: string }>();
  const updateSW = useRef<(reload?: boolean) => Promise<void>>(async () => {});
  useEffect(() => {
    announceAccountChange();
  }, [account?.csrf]);
  useEffect(() => {
    updateSW.current = registerSW({ onNeedRefresh: () => setUpdateReady(true) });
  }, []);
  const notify = (value: string) =>
    setMessage((old) =>
      old?.text === value
        ? old
        : {
            text: value,
            id: Date.now(),
            severity: /failed|error|could not|conflict/i.test(value)
              ? 'error'
              : /quota|unavailable|only.*device|full|warning/i.test(value)
                ? 'warning'
                : /saved|imported|deleted|created|activated|synchronized/i.test(value)
                  ? 'success'
                  : 'info',
          },
    );
  useEffect(() => {
    if (!account?.consent) return;
    return startAutoSync(
      account.generation,
      (fresh) => {
        if (fresh) setAccount(fresh);
        else void refreshAccount();
      },
      notify,
      () => setAccount(undefined),
    );
  }, [account?.generation, account?.consent]);
  const rememberGuest = () => {
    setGuest(true);
    try {
      localStorage.setItem('openfolio-guest', 'true');
    } catch {
      /* Local editing still works without preferences. */
    }
  };
  const navigate = (to: string, replace = false) => {
    void flushProject()
      .then(async () => {
        if (to === '/dashboard') await refresh();
        if (location.pathname !== to) {
          if (replace) history.replaceState({}, '', to);
          else history.pushState({}, '', to);
        }
        setPath(to);
        window.scrollTo(0, 0);
      })
      .catch((e) => notify(`Save before leaving failed: ${e.message}`));
  };
  const refresh = async () => {
    setProjects(await storage.listProjects());
  };
  const refreshAccount = async () => {
    try {
      setAccount(await api<Account>('/me'));
    } catch (error) {
      if (error instanceof CloudError && error.status === 401) setAccount(undefined);
    }
  };
  const openProject = async (p: LocalProject) => {
    if (p.cloud && account && navigator.onLine) {
      try {
        await pullProject(p.id, account);
        await refresh();
        await refreshAccount();
      } catch {
        notify(
          'Cloud is unavailable. Opening your saved local copy; pending changes remain queued.',
        );
      }
    }
    navigate(`/builder/${p.id}`);
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'The action failed. Please retry.');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    const storageBlocked = () =>
      notify(
        'Close other OpenFolio tabs to finish updating local storage, then refresh this tab. Existing projects and files are retained.',
      );
    window.addEventListener('project-storage-blocked', storageBlocked);
    const pop = () => {
      void flushProject()
        .then(refresh)
        .then(() => setPath(location.pathname))
        .catch((e) => notify(e.message));
    };
    window.addEventListener('popstate', pop);
    void refresh()
      .then(async () => {
        if ((await storage.listProjects()).length) rememberGuest();
      })
      .catch((e) => notify(`Local storage could not be opened: ${e.message}`));
    void storage.preference('storage-warning-dismissed', false).then((v) => setStorageWarning(!v));
    void api<ServerConfig>('/config')
      .then(async (s) => {
        setServer(s);
        document.title = `${s.branding.name} — ${branding.tagline}`;
        if (s.cloud) await refreshAccount();
      })
      .catch(() => undefined)
      .finally(() => setAuthLoading(false));
    const reconnect = () => {
      void api<ServerConfig>('/config')
        .then(async (s) => {
          setServer(s);
          if (s.cloud) await refreshAccount();
        })
        .catch(() => undefined);
    };
    const visible = () => {
      if (document.visibilityState === 'visible') reconnect();
    };
    window.addEventListener('online', reconnect);
    window.addEventListener('focus', reconnect);
    window.addEventListener('pageshow', reconnect);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.removeEventListener('project-storage-blocked', storageBlocked);
      window.removeEventListener('popstate', pop);
      window.removeEventListener('online', reconnect);
      window.removeEventListener('focus', reconnect);
      window.removeEventListener('pageshow', reconnect);
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);
  useEffect(() => {
    if (path === '/dashboard' && account)
      void api<Account>('/return', { method: 'POST' }, account)
        .then(setAccount)
        .catch((e) => notify(e.message));
  }, [path, account?.csrf]);
  const create = (preset = 'minimal') => {
    setCreation({ preset });
  };
  const finishCreation = async (name: string, type: ProjectType) => {
    rememberGuest();
    const p = createTypedProject(name, type, creation?.preset);
    await storage.saveProject(p);
    await storage.requestPersistence();
    await refresh();
    navigate(`/builder/${p.id}`);
  };
  const importFile = async (file: File) => {
    await run(async () => {
      const p = await importProject(file);
      rememberGuest();
      await refresh();
      navigate(`/builder/${p.id}`);
      notify('Backup imported as a new local project.');
    });
  };
  const ensureConsent = async () => {
    if (!account) throw new Error('Sign in with Discord to use optional cloud storage.');
    if (account.consent) return account;
    const days = server?.retention.normalDays || 7;
    if (
      !window.confirm(
        `Cloud projects will automatically be deleted after ${days} days without editing activity. Locally saved and downloaded projects are unaffected. Cloud storage is optional, with ${account.limits.projects} projects and ${readableBytes(account.limits.assetBytes)} shared by all projects. Authorize cloud storage?`,
      )
    )
      return;
    const a = await api<Account>(
      '/consent',
      { method: 'POST', body: JSON.stringify({ accept: true }) },
      account,
    );
    setAccount(a);
    return a;
  };
  const editorId = path.startsWith('/builder/') ? path.split('/')[2] : undefined;
  const selected = projects.find((p) => p.id === editorId);
  const deviceProjects = projects.filter(
    (p) =>
      !account ||
      p.cloud?.generation !== account.generation ||
      !account.projects.some((remote) => remote.id === p.id),
  );
  useEffect(() => {
    document.body.classList.toggle('editing-project', !!editorId);
    return () => document.body.classList.remove('editing-project');
  }, [editorId]);
  useEffect(() => {
    if (!authLoading && (account || guest) && path === '/signin') navigate('/dashboard', true);
  }, [authLoading, account?.csrf, guest, path]);
  useEffect(() => {
    if (!editorId || selected || !account?.projects.some((p) => p.id === editorId)) return;
    void pullProject(editorId, account)
      .then(refresh)
      .catch((e) => notify(e instanceof Error ? e.message : 'Cloud project could not be opened.'));
  }, [editorId, selected?.id, account?.generation]);
  const Link = ({
    to,
    children,
    className = '',
  }: {
    to: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a
      className={className}
      href={to}
      onClick={(e) => {
        if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
          e.preventDefault();
          navigate(to);
        }
      }}
    >
      {children}
    </a>
  );
  const logout = () =>
    void run(async () => {
      if (!account) return;
      await flushProject();
      await api('/logout', { method: 'POST' }, account);
      setAccount(undefined);
      rememberGuest();
      navigate('/dashboard');
      notify('Signed out. Local projects are still here.');
    });
  return (
    <>
      <a className="skip-link" href={editorId ? '#editor-main' : '#main-content'}>
        Skip to content
      </a>
      <GlobalNavigation
        account={account}
        loading={authLoading}
        guest={guest}
        compact={!!editorId}
        name={server?.branding.name}
        discord={!!server?.discord}
        navigate={navigate}
        logout={logout}
      />
      {creation && (
        <ProjectCreationDialog close={() => setCreation(undefined)} create={finishCreation} />
      )}
      {updateReady && (
        <div className="update-notice" role="status">
          <span>A new builder version is ready.</span>
          <button
            className="button small outline"
            onClick={() =>
              void run(async () => {
                await flushProject();
                await updateSW.current(true);
              })
            }
          >
            Save & update
          </button>
          <button className="tiny-button" onClick={() => setUpdateReady(false)}>
            Later
          </button>
        </div>
      )}
      <Notifications notice={message} dismiss={() => setMessage(undefined)} />
      {busy && (
        <div className="busy" role="status">
          Working… Your local files stay on this device.
        </div>
      )}
      {editorId ? (
        selected ? (
          <Suspense fallback={<div className="loading">Opening your studio…</div>}>
            <Editor
              key={selected.id}
              initial={selected}
              onNavigate={navigate}
              onLogout={logout}
              account={account}
              notify={notify}
              refreshAccount={refreshAccount}
              ensureConsent={ensureConsent}
              onBack={async () => {
                await refresh();
                navigate('/dashboard');
              }}
            />
          </Suspense>
        ) : (
          <main id="main-content" tabIndex={-1} className="document">
            <h1>Opening your project</h1>
            <p>
              Open this project from your cloud workspace, or import a backup if it is stored
              elsewhere.
            </p>
            <button onClick={() => navigate('/dashboard')}>Open my projects</button>
          </main>
        )
      ) : path === '/' ? (
        <>
          <main id="main-content" tabIndex={-1}>
            <section className="hero">
              <div className="hero-copy">
                <div className="eyebrow">
                  <span className="live-dot" /> YOUR INTERNET, ON YOUR TERMS
                </div>
                <h1>
                  Build it.
                  <br />
                  Download it.
                  <br />
                  <span className="serif">Own it.</span>
                  <span className="asterisk">✳︎</span>
                </h1>
                <p>
                  A home for your links, your work, your whole world.
                  <br className="desktop-only" /> Make it yours. Take it anywhere. Keep it forever.
                </p>
                <div className="hero-actions">
                  <button
                    className="button dark"
                    disabled={authLoading}
                    onClick={() => navigate(guest || account ? '/dashboard' : '/signin')}
                  >
                    {authLoading
                      ? 'Checking session…'
                      : guest || account
                        ? 'Open Dashboard'
                        : 'Start Building'}{' '}
                    <ArrowUpRight size={19} />
                  </button>
                  <Link to="/templates" className="text-link">
                    Explore templates <ArrowRight size={17} />
                  </Link>
                </div>
                <div className="hero-footnote">
                  <ShieldCheck size={15} /> No account needed <span>·</span> No paywalls{' '}
                  <span>·</span> No strings
                </div>
              </div>
              <div className="hero-visual">
                <div className="visual-top">
                  <span>
                    <span className="live-dot" /> A SPACE THAT FEELS LIKE YOU
                  </span>
                  <span>01 — 03</span>
                </div>
                <div className="sample-wrap">
                  <div className="sample-browser">
                    <div className="browser-dots">
                      <i />
                      <i />
                      <i />
                    </div>
                    <span>your-space / entirely yours</span>
                    <ArrowUpRight size={12} />
                  </div>
                  <iframe
                    title="Example personal website"
                    className="hero-preview"
                    sandbox="allow-scripts"
                    srcDoc={
                      renderProject(
                        newProject('Sample', 'glass'),
                        {},
                        true,
                        document.querySelector<HTMLMetaElement>('meta[name=preview-nonce]')
                          ?.content,
                      ).html
                    }
                  />
                </div>
                <div className="floating-note">
                  <span>↙</span> Make yourself at home.
                </div>
                <div className="ownership-label">
                  <Download size={15} />
                  <div>
                    <strong>Every pixel is yours.</strong>
                    <small>Export the code. Leave no trace.</small>
                  </div>
                  <Check size={17} />
                </div>
                <span className="visual-coordinate">PERSONAL SPACE, NO PERMISSION REQUIRED.</span>
              </div>
            </section>
            <section className="promise-strip">
              <span>BUILT FOR PEOPLE, NOT PLATFORMS</span>
              <div>
                <HardDrive size={18} /> Local by default
              </div>
              <div>
                <Code2 size={18} /> Real source code
              </div>
              <div>
                <Cloud size={18} /> Optional cloud sync
              </div>
              <div>
                <Leaf size={18} /> Free, for good
              </div>
            </section>
            <section className="section-heading">
              <div className="eyebrow">A SMALL START. ENDLESS POSSIBILITIES.</div>
              <div>
                <h2>
                  Your corner of the web,
                  <br />
                  <em>without the fine print.</em>
                </h2>
                <p>
                  Start with something beautiful. <br />
                  Make it something unmistakably you.
                </p>
              </div>
            </section>
            <div className="feature-grid">
              <article>
                <span className="feature-number">01 / CREATE</span>
                <Layers />
                <h3>
                  A blank canvas.
                  <br />A thousand possibilities.
                </h3>
                <p>
                  Arrange sections, mix colors, add motion, and fine-tune the code. Every tool is
                  free.
                </p>
                <Link to="/features">
                  Meet your studio <ArrowUpRight size={16} />
                </Link>
              </article>
              <article>
                <span className="feature-number">02 / KEEP</span>
                <HardDrive />
                <h3>
                  Your browser.
                  <br />
                  Your private workspace.
                </h3>
                <p>
                  Work without an account. Projects and files live on your device, with optional
                  cloud sync.
                </p>
                <Link to="/privacy">
                  Our privacy promise <ArrowUpRight size={16} />
                </Link>
              </article>
              <article>
                <span className="feature-number">03 / GO</span>
                <Download />
                <h3>
                  Take your site.
                  <br />
                  Leave the platform.
                </h3>
                <p>
                  Download HTML, CSS, JavaScript, and every available asset. Host wherever feels
                  like home.
                </p>
                <Link to="/docs">
                  Find your next home <ArrowUpRight size={16} />
                </Link>
              </article>
            </div>
            <section className="template-section">
              <div className="row">
                <div>
                  <div className="eyebrow">A FEW GOOD STARTING POINTS</div>
                  <h2>
                    Less blank page.
                    <br />
                    <em>More you.</em>
                  </h2>
                </div>
                <Link to="/templates" className="text-link">
                  All templates <ArrowUpRight size={16} />
                </Link>
              </div>
              <TemplateGrid limit={3} create={(preset) => create(preset)} />
            </section>
            <section className="closing">
              <span className="asterisk-static">✳︎</span>
              <h2>
                The internet could use
                <br />
                <em>a little more you.</em>
              </h2>
              <button
                className="button lime"
                disabled={authLoading}
                onClick={() => navigate(guest || account ? '/dashboard' : '/signin')}
              >
                {authLoading
                  ? 'Checking session…'
                  : guest || account
                    ? 'Open Dashboard'
                    : 'Start Building'}{' '}
                <ArrowUpRight size={18} />
              </button>
              <p>Free tools. Real ownership. A fresh start.</p>
            </section>
          </main>
        </>
      ) : path === '/templates' ? (
        <main id="main-content" tabIndex={-1} className="page">
          <div className="eyebrow">MAKE A LITTLE SPACE</div>
          <h1>
            A starting point,
            <br />
            <em>not a set of rules.</em>
          </h1>
          <p className="lede">Ten original templates. Every detail is yours to change.</p>
          <TemplateGrid create={(preset) => create(preset)} />
          <button
            className="button outline"
            onClick={() =>
              void run(async () => {
                const p = newProject('Blank canvas');
                p.config.sections = [];
                p.config.profile.name = 'Your name';
                p.config.profile.bio = '';
                await storage.saveProject(p);
                await refresh();
                navigate(`/builder/${p.id}`);
              })
            }
          >
            <Plus size={16} /> Start a blank canvas
          </button>
        </main>
      ) : path === '/signin' ? (
        account || authLoading ? (
          <main id="main-content" tabIndex={-1} className="document" role="status">
            Opening your workspace…
          </main>
        ) : (
          <main id="main-content" tabIndex={-1} className="signin page">
            <div className="eyebrow">COME AS YOU ARE</div>
            <h1>How would you like to build?</h1>
            <p className="lede">The same creative tools, with or without an account.</p>
            <div className="signin-options">
              <article>
                <HardDrive size={28} />
                <h2>Stay Local</h2>
                <p>
                  All customization tools. Projects and media saved on your device. Export a
                  complete standalone website and keep editing without an account.
                </p>
                <button
                  className="button dark"
                  onClick={() => {
                    rememberGuest();
                    navigate('/dashboard');
                  }}
                >
                  Continue as Guest <ArrowUpRight size={18} />
                </button>
              </article>
              <article>
                <Cloud size={28} />
                <h2>Bring It Along</h2>
                <p>
                  All customization tools, automatic project and asset sync across devices, and{' '}
                  {readableBytes(server?.limits.assetBytes || 10485760)} of shared cloud asset
                  storage.
                </p>
                <p className="retention-note">
                  Cloud projects expire after {server?.retention.normalDays || 7} days without
                  editing, unless protected by Extended Retention.
                </p>
                {account ? (
                  <button className="button outline" onClick={() => navigate('/account')}>
                    Account settings <ArrowRight size={16} />
                  </button>
                ) : server?.discord ? (
                  <a className="button outline" href="/api/auth/discord">
                    Sign in with Discord <ArrowUpRight size={18} />
                  </a>
                ) : (
                  <p className="inline-notice">
                    {!server || server.cloudStatus === 'unavailable'
                      ? 'The cloud backend is unavailable. Your local studio is fully available.'
                      : 'Discord sign-in is not configured on this instance. The complete local studio is available.'}
                  </p>
                )}
              </article>
            </div>
            <p className="fine-print">
              Local storage can be lost when browser data is cleared, private browsing ends, or the
              browser evicts it. Download regular ZIP backups.
            </p>
          </main>
        )
      ) : path === '/dashboard' ? (
        <main id="main-content" tabIndex={-1} className="page dashboard">
          <div className="row">
            <div>
              <div className="eyebrow">YOUR OWN LITTLE INTERNET</div>
              <h1>Your websites</h1>
              <p className="lede">Open a project, start something new, or bring in a backup.</p>
            </div>
            <div className="actions">
              <label className="button outline">
                <Upload size={16} /> Import backup
                <input
                  type="file"
                  accept=".zip"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void importFile(f);
                    e.target.value = '';
                  }}
                />
              </label>
              <button className="button dark" onClick={() => create()}>
                <Plus size={17} /> Create a website
              </button>
            </div>
          </div>
          {storageWarning && (
            <div className="storage-banner">
              <HardDrive size={21} />
              <div>
                <strong>Saved here. Backed up by you.</strong>
                <p>
                  Projects live in this browser. Clearing browser data, private browsing, or storage
                  eviction can remove them. Download regular ZIP backups.
                </p>
              </div>
              <button
                className="icon-button"
                aria-label="Dismiss storage notice"
                onClick={() => {
                  setStorageWarning(false);
                  void storage.setPreference('storage-warning-dismissed', true);
                }}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {(deviceProjects.length > 0 || !account?.projects.length) && (
            <div className="row workspace-label">
              <h2>
                <HardDrive size={18} /> On this device{' '}
                <span className="count">{deviceProjects.length}</span>
              </h2>
              <span className="subtle">Saved in this browser</span>
            </div>
          )}
          {!deviceProjects.length && !account?.projects.length && (
            <section className="dashboard-empty">
              <Layers size={30} />
              <h2>Your first website starts here</h2>
              <p>Create a website or import a Project Backup. All tools are available locally.</p>
            </section>
          )}
          <div className="project-grid">
            {deviceProjects.map((p) => (
              <LocalProjectCard
                key={p.id}
                project={p}
                open={() => void run(() => openProject(p))}
                run={run}
                refresh={refresh}
              />
            ))}
          </div>
          <div className="cloud-panel">
            <div className="row">
              <h2>
                <Cloud size={20} /> Cloud workspace
              </h2>
              <Link to="/account" className="text-link">
                {account ? 'Manage storage' : 'About optional sync'} <ChevronRight size={15} />
              </Link>
            </div>
            {account ? (
              <>
                <p className="fine-print">Application build {appBuild}</p>
                <details className="storage-summary">
                  <summary>
                    Storage & retention · {readableBytes(account.usedBytes)} /{' '}
                    {readableBytes(account.limits.assetBytes)} · {account.projects.length}/
                    {account.limits.projects} projects
                  </summary>
                  <CloudSummary account={account} />
                </details>
                <CloudProjects
                  account={account}
                  cachedProjects={projects.filter(
                    (p) => p.cloud?.generation === account.generation,
                  )}
                  run={run}
                  refresh={async () => {
                    await refresh();
                    await refreshAccount();
                  }}
                  open={(id) => navigate(`/builder/${id}`)}
                />
                <p className="fine-print">
                  Enable cloud saving once for a project. Its changes and eligible files then sync
                  automatically, including after you reconnect. Other local projects stay on this
                  device.
                </p>
              </>
            ) : (
              <p>
                Sign in to carry up to {server?.limits.projects || 3} projects between devices. Your
                local projects are unlimited.{' '}
                <a href={server?.discord ? '/api/auth/discord' : '/signin'}>
                  Sign In with Discord <ArrowUpRight size={13} />
                </a>
              </p>
            )}
          </div>
        </main>
      ) : path === '/account' ? (
        <main id="main-content" tabIndex={-1} className="page account">
          <div className="eyebrow">ONLY WHAT YOU NEED</div>
          <h1>
            Account & storage<span className="title-dot">.</span>
          </h1>
          {account ? (
            <>
              <div className="row">
                <p className="lede">Signed in as {account.name}</p>
                <button
                  className="button outline small"
                  onClick={() =>
                    void run(async () => {
                      await api('/logout', { method: 'POST' }, account);
                      setAccount(undefined);
                      notify('Signed out. Local projects are still here.');
                    })
                  }
                >
                  <LogOut size={14} /> Sign out
                </button>
              </div>
              <p className="fine-print">Application build {appBuild}</p>
              <CloudSummary account={account} />
              <section className="settings-card">
                <h2>Extended Retention</h2>
                <p>
                  Protect your workspace for {server?.retention.vacationDays || 21} days. Returning
                  in the final 72 hours schedules a normal {server?.retention.normalDays || 7}-day
                  cycle after protection ends, once. Edits during protection don’t restart it.
                </p>
                <p>
                  Next eligible:{' '}
                  {account.retention.nextVacationAt
                    ? new Date(account.retention.nextVacationAt).toLocaleString()
                    : 'Available now'}
                </p>
                <button
                  className="button dark small"
                  disabled={
                    !account.active ||
                    !!(
                      account.retention.nextVacationAt &&
                      Date.now() < account.retention.nextVacationAt
                    )
                  }
                  onClick={() =>
                    void run(async () => {
                      setAccount(await api<Account>('/vacation', { method: 'POST' }, account));
                      notify('Extended Retention activated using the server clock.');
                    })
                  }
                >
                  Activate Extended Retention <ArrowUpRight size={15} />
                </button>
              </section>
              <section className="settings-card">
                <h2>Synchronized files</h2>
                <p>
                  Removing a cloud file frees quota and preserves copies on your devices. Other
                  devices may show an unavailable placeholder.
                </p>
                {account.assets.map((a) => (
                  <div className="asset-row" key={a.id}>
                    <span>
                      <strong>{a.name}</strong>
                      <small>
                        {readableBytes(a.size)} ·{' '}
                        {a.ready ? 'Synced to cloud' : 'Synchronization pending'}
                      </small>
                    </span>
                    <button
                      className="icon-button"
                      aria-label={`Remove cloud ${a.name}`}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Remove ${a.name} from cloud storage? Every project using this cloud copy may show an unavailable file on other devices. Local copies stay on their devices.`,
                          )
                        )
                          void run(async () => {
                            await api(
                              `/assets/${a.id}`,
                              {
                                method: 'DELETE',
                                headers: { 'x-workspace-generation': account.generation },
                              },
                              account,
                            );
                            await refreshAccount();
                          });
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </section>
              <section className="settings-card">
                <h2>Cloud projects</h2>
                {account.projects.map((p) => (
                  <div className="asset-row" key={p.id}>
                    <span>{p.title}</span>
                    <button
                      className="button outline small"
                      onClick={() => {
                        if (
                          window.confirm(
                            `Delete cloud project “${p.title}” and files synchronized through it? Local projects and backups remain untouched.`,
                          )
                        )
                          void run(async () => {
                            await api(
                              `/projects/${p.id}`,
                              {
                                method: 'DELETE',
                                headers: {
                                  'x-workspace-generation': account.generation,
                                  'x-project-revision': String(p.revision),
                                },
                              },
                              account,
                            );
                            await storage.detachCloud(p.id);
                            await refreshAccount();
                            await refresh();
                          });
                      }}
                    >
                      Delete cloud copy
                    </button>
                  </div>
                ))}
              </section>
              <section className="settings-card danger">
                <h2>Delete account</h2>
                <p>
                  Removes your active account, sessions, cloud projects, and cloud files. Local
                  projects and downloaded backups are separate. Server backup copies follow the
                  instance operator’s backup policy.
                </p>
                <button
                  className="button outline small"
                  onClick={() => {
                    if (
                      window.confirm(
                        'Permanently delete your account and all active cloud content?',
                      )
                    )
                      void run(async () => {
                        await api('/account', { method: 'DELETE' }, account);
                        setAccount(undefined);
                        notify('Account and active cloud data deleted. Local projects are safe.');
                      });
                  }}
                >
                  Delete account and cloud data
                </button>
              </section>
            </>
          ) : (
            <>
              <p className="lede">
                Accounts are optional. Sign in with Discord to enable cloud storage.
              </p>
              <button className="button dark" onClick={() => navigate('/signin')}>
                Sign-in options <ArrowUpRight size={16} />
              </button>
            </>
          )}
        </main>
      ) : (
        <DocumentPage
          path={path}
          Link={Link}
          create={() => navigate(guest || account ? '/dashboard' : '/signin')}
          actionLabel={guest || account ? 'Open Dashboard' : 'Start Building'}
        />
      )}
      {!editorId && (
        <footer className="site-footer">
          <div>
            <Link to="/" className="brand">
              <Layers size={21} />
              Eventriggers' {server?.branding.name || branding.name}
            </Link>
            <p>
              A little corner of the internet.
              <br />
              Entirely yours.
            </p>
          </div>
          <div>
            <Link to="/features">Features</Link>
            <Link to="/templates">Templates</Link>
            <Link to={guest || account ? '/dashboard' : '/signin'}>
              {guest || account ? 'Dashboard' : 'Start Building'}
            </Link>
          </div>
          <div>
            <Link to="/docs">Self-hosting</Link>
            <Link to="/docs/import-export">Import & export</Link>
            <Link to="/faq">Questions & answers</Link>
          </div>
          <div>
            <Link to="/privacy">Privacy</Link>
            <Link to="/availability">Service availability</Link>
            <a href="https://github.com/ziggy-mc/evtrg-openfolio" target="_blank" rel="noreferrer">
              Source code <ExternalLink size={12} />
            </a>
          </div>
          <div className="footer-bottom">
            <span>Build {appBuild}</span>
            <span>Built for ownership. Designed for everyone.</span>
            <span>NO ADS. NO TRACKING. JUST YOU.</span>
          </div>
        </footer>
      )}
    </>
  );
}
function TemplateGrid({ create, limit }: { create: (preset: string) => void; limit?: number }) {
  const samples = useState(() =>
    templateLibrary.map((template) => ({
      ...template,
      project: newProject(template.title, template.id),
    })),
  )[0];
  return (
    <div className="template-grid">
      {samples.slice(0, limit).map((template) => (
        <button className="template-tile" key={template.id} onClick={() => create(template.id)}>
          <div className="template-preview">
            <iframe
              title={`${template.title} template preview`}
              loading="lazy"
              sandbox="allow-scripts"
              tabIndex={-1}
              srcDoc={
                renderProject(
                  template.project,
                  {},
                  true,
                  document.querySelector<HTMLMetaElement>('meta[name=preview-nonce]')?.content,
                ).html
              }
            />
            <span className="template-use">
              Use template <ArrowUpRight size={14} />
            </span>
          </div>
          <div className="row">
            <span>
              <strong>{template.title}</strong>
              <small>{template.category}</small>
            </span>
            <ArrowUpRight size={18} />
          </div>
        </button>
      ))}
    </div>
  );
}
function CloudSummary({ account: a }: { account: Account }) {
  const remaining = Math.max(0, Math.ceil((a.retention.expiresAt - Date.now()) / 86400000));
  return (
    <div className="cloud-summary">
      <div>
        <strong>
          Cloud storage: {readableBytes(a.usedBytes)} / {readableBytes(a.limits.assetBytes)}
        </strong>
        <progress value={a.usedBytes} max={a.limits.assetBytes} />
        <small>
          {a.projects.length} / {a.limits.projects} cloud projects
        </small>
      </div>
      <div>
        <strong>
          {a.active
            ? `${remaining} day${remaining === 1 ? '' : 's'} remaining`
            : 'No active cloud workspace'}
        </strong>
        <small>
          {a.active
            ? `Expires ${new Date(a.retention.expiresAt).toLocaleString()}`
            : 'Save a project to start your cloud workspace.'}
        </small>
        {a.retention.vacationEnd && Date.now() < a.retention.vacationEnd && (
          <small>Protected until {new Date(a.retention.vacationEnd).toLocaleString()}</small>
        )}
      </div>
    </div>
  );
}
function DocumentPage({
  path,
  Link,
  create,
  actionLabel,
}: {
  actionLabel: string;
  path: string;
  Link: React.ComponentType<{ to: string; children: React.ReactNode; className?: string }>;
  create: () => void;
}) {
  const pages: Record<
    string,
    { eyebrow: string; title: string; intro: string; sections: [string, React.ReactNode][] }
  > = {
    '/features': {
      eyebrow: 'EVERY TOOL. EVERYONE.',
      title: 'A full studio, freely yours.',
      intro:
        'Build a personal profile, a portfolio, a bio-link page, or a home for your next idea.',
      sections: [
        [
          'Shape your space',
          'Customize profiles, banners, backgrounds, gradients, images and video, typography, glass cards, borders, layouts, and motion. Arrange text, links, galleries, portfolios, skills, contact details, audio players, and embedded media.',
        ],
        [
          'Go a little deeper',
          'Edit custom HTML, CSS, and JavaScript in a syntax-highlighted editor. Preview code in an opaque-origin sandbox with no access to builder sessions or APIs. The same renderer produces your preview and your exported website.',
        ],
        [
          'Build locally. Sync optionally.',
          'Local projects and media autosave in IndexedDB. A cached application works offline after its first successful production load. Optional Discord sign-in adds a small private cloud workspace. No AI generation, accounts, ads, or payment are needed to build and export.',
        ],
        [
          'Export everything',
          'Export deployable HTML, CSS, JavaScript and runtime assets, with an optional deployment target. Download a separate Project Backup for editing again. Remove or replace the footer for free.',
        ],
      ],
    },
    '/docs': {
      eyebrow: 'TAKE IT ANYWHERE',
      title: 'A website without a landlord.',
      intro: 'Your exported site is ordinary files. Keep them, change them, host them anywhere.',
      sections: [
        [
          'Private browser preview',
          'In the builder, choose Open private preview, allow access, then open the preview URL in a new tab. It uses the latest settings and files saved in this browser and requires your signed-in account. You can revoke access from the same dialog. Sending this link does not share or publish your website; use an export for hosting.',
        ],
        [
          '1. Download your website',
          'Choose Export Website in the studio or dashboard. Edit the ZIP filename and choose None, Vercel, Render, Self-hosted, or Docker. The included-file summary follows your selection. Website exports contain runtime files and the selected deployment configuration; editable project data belongs in a separate Project Backup.',
        ],
        [
          '2. Choose static hosting',
          'Upload index.html, css/, js/, and assets/ to GitHub Pages or any static host. For GitHub Pages, put the files at the repository root and enable Settings → Pages for that branch. Nginx and Apache can serve the directory directly; no Node.js or build process is required.',
        ],
        [
          '3. Preview on your computer',
          'Choose Self-hosted to include the dependency-free Node server and startup scripts. With Node.js 22+, run npm start, double-click start-windows.bat, or run sh start-linux.sh / sh start-macos.sh. Open http://127.0.0.1:3000. None exports need an ordinary static server for local preview.',
        ],
        [
          '4. Operate a public server',
          'Vercel exports include vercel.json: commit the extracted files at the repository root and import that repository into Vercel. Its exact static build command copies index.html, css/, js/, and assets/ into public/. Render uses a static-site render.yaml Blueprint. Self-hosted includes optional PM2 scripts; Docker includes its container files. Use HTTPS for public access.',
        ],
        [
          'Keep editing',
          <>
            Use Download Project Backup, then import that backup to restore settings, custom source
            and available assets.{' '}
            <Link to="/docs/import-export">
              Read the import and export guide <ArrowUpRight size={14} />
            </Link>
          </>,
        ],
      ],
    },
    '/docs/import-export': {
      eyebrow: 'YOUR FILES, FULL CIRCLE',
      title: 'Back up. Bring back. Begin again.',
      intro: 'Export Website and Download Project Backup create separate ZIP formats.',
      sections: [
        [
          'What is included',
          'Export Website contains HTML, CSS, JavaScript, runtime assets and only the selected deployment files. None is the default. Download Project Backup contains project.json, editable configuration, custom source and original available assets, with no cloud/session transport state. Both use your latest local edits even when cloud saving is pending.',
        ],
        [
          'Restore a project',
          'Choose Import backup on the dashboard and select a Project Backup ZIP. Website-only exports cannot be reimported; older combined archives remain compatible. Importing creates a new local project without overwriting an existing one. Cloud upload remains optional. Archives are validated for schema, paths, signatures, counts and decompression limits.',
        ],
        [
          'Files from another device',
          'Cloud-synchronized media downloads automatically when you open the project, and temporary failures retry while you are signed in. Exports try retrieval again before listing unavailable files. Files kept local by choice or quota, deleted cloud copies, and expired workspaces may need their original files. Incomplete exports require explicit acknowledgement.',
        ],
        [
          'Remote media',
          'YouTube and Spotify embeds and external links deliberately depend on those services. Custom code can add remote dependencies too. These are your choices; the generated base website has no builder callbacks.',
        ],
      ],
    },
    '/privacy': {
      eyebrow: 'LESS DATA. MORE YOU.',
      title: 'Private by design.',
      intro: 'Your creativity doesn’t need to become someone else’s dataset.',
      sections: [
        [
          'Guest projects never upload',
          'Project settings, custom code, media, thumbnails represented by project previews, and editor preferences are stored in your browser using IndexedDB. Guest create, edit, preview, import, and export happen on-device. Browser data can be lost. Download regular backups.',
        ],
        [
          'Optional cloud storage',
          'Discord sign-in requests only identify. We store a Discord account identifier, display name, avatar reference (no separate image copy), hashed expiring sessions, and the cloud content you explicitly choose to save. Discord tokens are discarded after sign-in and revocation is attempted. We do not request email, friends, guilds, messages, or connections.',
        ],
        [
          'Private preview permissions',
          'An optional private preview URL requires sign-in and explicit permission in this browser. Project settings and files remain in browser storage unless you separately enable cloud saving. The server stores only an account-bound preview identifier, local project identifier and expiration date. Permission can be revoked and expires automatically; account deletion removes these records. Other accounts cannot use the link.',
        ],
        [
          'Automatic deletion',
          'Cloud workspaces expire after seven days without meaningful edits by default. Views, normal sign-ins, previews, exports, polling, and unchanged saves do not reset the timer. Extended Retention protects for 21 days. A deliberate return in the final 72 hours adds one normal seven-day cycle after protection ends. Next activation is 35 days after activation. Instance operators can configure quotas and periods; account settings show authoritative timestamps.',
        ],
        [
          'What deletion means',
          'Cloud expiry and deletion remove active cloud documents and files without touching local projects or downloaded backups. Expired assets cannot be fetched even before the cleanup worker runs. Minimal account and cooldown metadata remains until account deletion. Operator-managed backups may retain old data until backup expiry; consult your operator’s policy. We do not promise immediate erasure from backups.',
        ],
        [
          'No surveillance',
          'There are no advertising trackers, fingerprinting scripts, third-party analytics, mandatory branding, or AI generators. Hosting infrastructure and the operator may keep access/security logs. Optional third-party media loads in your exported site when you add it.',
        ],
      ],
    },
    '/availability': {
      eyebrow: 'AN HONEST AGREEMENT',
      title: 'Yours, even when we’re offline.',
      intro:
        'This service is provided as-is and as available, without a guaranteed uptime or service-level agreement.',
      sections: [
        [
          'Local work keeps going',
          'After a successful production load has cached the application, guest projects can be edited and exported offline. Let the initial cache finish and download backups. Private browsing or browser storage removal can erase local work and the application cache.',
        ],
        [
          'Cloud is a convenience',
          'Cloud sync requires a working network, the instance API, MongoDB, storage, and Discord for new sign-ins. The builder does not publicly host user websites. Export and self-host them.',
        ],
        [
          'Your website is independent',
          'Exported files keep working without this service. Keep your ZIP files somewhere safe. Optional external embeds and custom-code dependencies rely on their respective services.',
        ],
        [
          'Operate your own instance',
          'The complete application source and deployment documentation are in the repository. Configure your own branding, Discord application, MongoDB, filesystem storage, and HTTPS reverse proxy.',
        ],
      ],
    },
    '/faq': {
      eyebrow: 'GOOD QUESTIONS',
      title: 'A few things to know.',
      intro: 'No fine print, just practical answers.',
      sections: [
        [
          'Is it actually free?',
          'Yes. No subscriptions, premium customization, advertisements, or payment features. Cloud storage has reasonable configurable quotas; local creation and export remain available when it fills.',
        ],
        [
          'Do I need an account?',
          'No. Choose Continue as Guest. Editing, in-editor preview, media, templates, imports, and ZIP exports work locally. Discord sign-in enables optional cloud synchronization and permission-protected private preview URLs.',
        ],
        [
          'Can I remove the footer?',
          'Yes. In the studio, open the Footer category. Disable it, replace the text, or add your own copyright notice and link. It stays removed in exports.',
        ],
        [
          'What happens when cloud storage fills?',
          'Files are saved locally first. Files that don’t fit stay on the current device. Status labels show what is synchronized. Eligible local files retry automatically when room becomes available. Deliberately removed cloud copies require an explicit restore.',
        ],
        [
          'Why are some assets missing?',
          'They may have remained on another device or their cloud copy was removed. References remain in the project. Re-upload the original file in Assets to restore it.',
        ],
        [
          'Can I write my own code?',
          'Yes. The optional source editor supports HTML, CSS, and JavaScript with syntax highlighting and validation. Custom code runs in a sandboxed preview; exported source is yours to change freely.',
        ],
        [
          'Can I keep cloud data while away?',
          'Activate Extended Retention in account settings for a fixed protected period. Exact expiry and eligibility dates are displayed. Normal login alone doesn’t restart retention.',
        ],
      ],
    },
  };
  const p = pages[path];
  if (!p)
    return (
      <main id="main-content" tabIndex={-1} className="document">
        <h1>This page wandered off.</h1>
        <Link to="/">
          Back to the beginning <ArrowRight size={16} />
        </Link>
      </main>
    );
  return (
    <main id="main-content" tabIndex={-1} className="document">
      <div className="eyebrow">{p.eyebrow}</div>
      <h1>{p.title}</h1>
      <p className="lede">{p.intro}</p>
      {p.sections.map(([title, body]) => (
        <section key={title}>
          <h2>{title}</h2>
          <p>{body}</p>
        </section>
      ))}
      <button className="button dark" onClick={create}>
        {actionLabel} <ArrowUpRight size={17} />
      </button>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Boundary>
      {location.pathname.startsWith('/preview/') ? (
        <Suspense fallback={<div className="loading">Verifying private preview…</div>}>
          <PrivatePreviewPage id={location.pathname.split('/')[2]} />
        </Suspense>
      ) : (
        <App />
      )}
    </Boundary>
  </React.StrictMode>,
);
