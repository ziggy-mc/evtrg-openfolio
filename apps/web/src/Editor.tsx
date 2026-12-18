import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  useId,
  isValidElement,
  cloneElement,
  type ReactNode,
  type ReactElement,
} from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  ArrowUpRight,
  Download,
  Undo2,
  Redo2,
  Monitor,
  Smartphone,
  Tablet,
  Laptop,
  Maximize2,
  Minimize2,
  Plus,
  GripVertical,
  Trash2,
  Eye,
  EyeOff,
  Image,
  Type,
  Link,
  Code2,
  Cloud,
  HardDrive,
  Upload,
  Check,
  Layers,
  Palette,
  FolderOpen,
  X,
  Copy,
} from 'lucide-react';
import {
  newId,
  newProject,
  projectSchema,
  type LocalProject,
  type Config,
  type Section,
} from '../../../packages/shared/src/schema';
import { renderProject } from '../../../packages/shared/src/render';
import * as storage from './storage';
import { type LocalAsset } from './storage';
import { type Account, api, syncAsset, syncProject, pullProject, CloudError } from './cloud';
import { checkFile, supported } from './archive';
import { safeExport, readableBytes } from './actions';
const SourceEditor = lazy(() => import('./SourceEditor'));
type Props = {
  initial: LocalProject;
  account?: Account;
  notify: (s: string) => void;
  refreshAccount: () => Promise<void>;
  ensureConsent: () => Promise<Account | undefined>;
  onBack: () => Promise<void>;
};
const types: Section['type'][] = [
  'text',
  'links',
  'image',
  'button',
  'divider',
  'gallery',
  'portfolio',
  'skills',
  'contact',
  'embed',
  'card',
  'audio',
];
const socialPresets: Record<string, string> = {
  Discord: 'https://discord.com/users/',
  GitHub: 'https://github.com/',
  YouTube: 'https://youtube.com/@',
  Twitch: 'https://twitch.tv/',
  Instagram: 'https://instagram.com/',
  TikTok: 'https://tiktok.com/@',
  Spotify: 'https://open.spotify.com/',
  X: 'https://x.com/',
  Steam: 'https://steamcommunity.com/id/',
  Website: 'https://example.com',
  Custom: 'https://',
};
function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {isValidElement(children)
        ? cloneElement(children as ReactElement<{ id?: string }>, { id })
        : children}
      {hint && <small>{hint}</small>}
    </div>
  );
}
function TextField({
  label,
  value,
  onChange,
  multiline = false,
  max = 4000,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  multiline?: boolean;
  max?: number;
}) {
  return (
    <Field label={label}>
      {multiline ? (
        <textarea
          value={value}
          maxLength={max}
          rows={3}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
}
function Range({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  unit = 'px',
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (n: number) => void;
  unit?: string;
}) {
  return (
    <Field label={`${label} · ${value}${unit}`}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </Field>
  );
}
function Color({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
}) {
  return (
    <Field label={label}>
      <span className="color-input">
        <input
          aria-label={label}
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <code>{value.toUpperCase()}</code>
      </span>
    </Field>
  );
}
function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (b: boolean) => void;
}) {
  return (
    <label className="toggle">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
}) {
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </Field>
  );
}
export default function Editor({
  initial,
  account,
  notify,
  refreshAccount,
  ensureConsent,
  onBack,
}: Props) {
  const [history, setHistory] = useState<{
    past: LocalProject[];
    present: LocalProject;
    future: LocalProject[];
  }>({ past: [], present: initial, future: [] });
  const p = history.present;
  const latest = useRef(p);
  latest.current = p;
  const [selected, setSelected] = useState('profile'),
    [leftTab, setLeftTab] = useState('sections'),
    [rightTab, setRightTab] = useState('content'),
    [mobileTab, setMobileTab] = useState('preview'),
    [viewport, setViewport] = useState(() =>
      window.innerWidth < 760 ? { width: 390, height: 844 } : { width: 900, height: 740 },
    ),
    [fullscreen, setFullscreen] = useState(false),
    [saveStatus, setSaveStatus] = useState('Saved locally'),
    [working, setWorking] = useState(false),
    [assets, setAssets] = useState<LocalAsset[]>([]),
    [urls, setUrls] = useState<Record<string, string>>({}),
    [assetTick, setAssetTick] = useState(0),
    [runtimeError, setRuntimeError] = useState(''),
    [showAdd, setShowAdd] = useState(false);
  const iframe = useRef<HTMLIFrameElement>(null),
    dragId = useRef(''),
    previewContainer = useRef<HTMLDivElement>(null);
  const [previewWidth, setPreviewWidth] = useState(900);
  const [syncNewFiles, setSyncNewFiles] = useState(true);
  useEffect(() => {
    void storage.preference('sync-new-files', true).then(setSyncNewFiles);
  }, []);
  const manifestKey = JSON.stringify(p.assets);
  useEffect(() => {
    const element = previewContainer.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) =>
      setPreviewWidth(Math.max(1, entries[0].contentRect.width - 48)),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const run = async (fn: () => Promise<void>) => {
    setWorking(true);
    try {
      await fn();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'The action failed.');
    } finally {
      setWorking(false);
    }
  };
  const edit = (recipe: (project: LocalProject) => void) =>
    setHistory((h) => {
      const next = structuredClone(h.present);
      recipe(next);
      next.updatedAt = new Date().toISOString();
      return { past: [...h.past, h.present].slice(-60), present: next, future: [] };
    });
  const change = <K extends keyof Config>(key: K, recipe: (part: Config[K]) => void) =>
    edit((project) => recipe(project.config[key]));
  const setCloud = (cloud: LocalProject['cloud']) =>
    setHistory((h) => ({ ...h, present: { ...h.present, cloud } }));
  useEffect(() => {
    setSaveStatus('Saving…');
    const timer = setTimeout(() => {
      void storage
        .saveProject(p)
        .then(() => setSaveStatus('Saved locally'))
        .catch((e) => {
          setSaveStatus('Save failed');
          notify(`Local saving failed: ${e.message}. Export a backup now.`);
        });
    }, 450);
    return () => clearTimeout(timer);
  }, [p]);
  useEffect(
    () => () => {
      void storage.saveProject(latest.current);
    },
    [],
  );
  useEffect(() => {
    let cancelled = false;
    void storage
      .getAssets(p.id)
      .then(async (a) => {
        const map = await storage.previewAssets(p);
        if (!cancelled) {
          setAssets(a);
          setUrls(map);
        }
      })
      .catch((e) => notify(e.message));
    return () => {
      cancelled = true;
    };
  }, [p.id, manifestKey, assetTick]);
  useEffect(() => {
    void storage
      .preference(
        'editor-viewport',
        window.innerWidth < 760 ? { width: 390, height: 844 } : { width: 900, height: 740 },
      )
      .then(setViewport);
  }, []);
  useEffect(() => {
    void storage.setPreference('editor-viewport', viewport);
  }, [viewport]);
  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (
        e.source === iframe.current?.contentWindow &&
        e.origin === 'null' &&
        e.data?.type === 'openfolio-preview-error' &&
        typeof e.data.message === 'string'
      )
        setRuntimeError(e.data.message.slice(0, 300));
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        void storage.saveProject(latest.current).then(() => setSaveStatus('Saved locally'));
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const undo = () =>
    setHistory((h) => {
      const prev = h.past.at(-1);
      return prev
        ? {
            past: h.past.slice(0, -1),
            present: { ...prev, updatedAt: new Date().toISOString(), cloud: h.present.cloud },
            future: [h.present, ...h.future],
          }
        : h;
    });
  const redo = () =>
    setHistory((h) =>
      h.future.length
        ? {
            past: [...h.past, h.present],
            present: {
              ...h.future[0],
              updatedAt: new Date().toISOString(),
              cloud: h.present.cloud,
            },
            future: h.future.slice(1),
          }
        : h,
    );
  const section = p.config.sections.find((s) => s.id === selected);
  const sectionEdit = (fn: (s: Section) => void) =>
    edit((project) => {
      const s = project.config.sections.find((s) => s.id === selected);
      if (s) fn(s);
    });
  const move = (id: string, delta: number) =>
    change('sections', (sections) => {
      const i = sections.findIndex((s) => s.id === id);
      const j = i + delta;
      if (i >= 0 && j >= 0 && j < sections.length)
        [sections[i], sections[j]] = [sections[j], sections[i]];
    });
  const addSection = (type: Section['type']) => {
    const id = newId();
    edit((project) =>
      project.config.sections.push({
        id,
        type,
        title: type === 'divider' ? '' : `New ${type}`,
        body: '',
        url: '',
        items: [],
        visible: true,
      }),
    );
    setSelected(id);
    setShowAdd(false);
    setRightTab('content');
    setMobileTab('properties');
  };
  const sync = async () => {
    const a = await ensureConsent();
    if (!a) return;
    try {
      const snapshot = latest.current;
      const synced = await syncProject(snapshot, a);
      setCloud(synced.cloud);
      for (const asset of await storage.getAssets(p.id)) {
        if (
          asset.blob &&
          asset.syncEnabled !== false &&
          !a.assets.some((m) => m.id === asset.meta.id && m.ready && m.hash === asset.hash)
        ) {
          const current = await api<Account>('/me');
          await syncAsset(p.id, asset.meta.id, current);
        }
      }
      await refreshAccount();
      setAssetTick((n) => n + 1);
      notify('Project synchronized. File status shows which assets are available in cloud.');
    } catch (e) {
      if (e instanceof CloudError && e.code === 'REVISION_CONFLICT') {
        await storage.cloneProject(latest.current, `${p.title.slice(0, 70)} — sync conflict`);
        notify(
          'Both versions are safe. A separate local conflict copy was created. Use “Download cloud version” to review the other device’s changes.',
        );
      } else throw e;
    }
  };
  const upload = async (file: File, replaceId?: string) => {
    const mime = await checkFile(file, file.name);
    const previous = replaceId ? await storage.getAsset(p.id, replaceId) : undefined;
    const syncEnabled = previous?.syncEnabled ?? syncNewFiles;
    const hash = await storage.fingerprint(file);
    const meta = {
      id: replaceId || newId(),
      name: file.name.slice(0, 180),
      mime,
      size: file.size,
      hash,
    };
    await storage.saveAsset({
      key: `${p.id}:${meta.id}`,
      projectId: p.id,
      meta,
      blob: new Blob([file], { type: mime }),
      status: 'local',
      syncEnabled,
      hash,
    });
    const next = structuredClone(latest.current);
    next.assets = next.assets.filter((a) => a.id !== meta.id);
    next.assets.push(meta);
    next.updatedAt = new Date().toISOString();
    edit((project) => {
      project.assets = next.assets;
    });
    await storage.saveProject(next);
    setAssetTick((n) => n + 1);
    if (next.cloud && account && syncEnabled) {
      try {
        const a = await api<Account>('/me');
        if (a.assets.some((x) => x.id === meta.id)) {
          notify(
            'Replacement saved locally. Remove the previous cloud file in storage settings, then sync this file manually.',
          );
          return;
        }
        const saved = await syncProject(next, a);
        setCloud(saved.cloud);
        await syncAsset(p.id, meta.id, a);
        await refreshAccount();
        setAssetTick((n) => n + 1);
      } catch (e) {
        notify(
          `${e instanceof Error ? e.message : 'Cloud sync failed'} Your file is saved locally.`,
        );
      }
    }
  };
  const assetSelect = (
    label: string,
    id: string | undefined,
    onChange: (id: string | undefined) => void,
    kind = '',
  ) => (
    <Field label={label} hint="Upload files in the Assets tab.">
      <select value={id || ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">None</option>
        {p.assets
          .filter((a) => !kind || a.mime.startsWith(kind))
          .map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
              {!urls[a.id] ? ' (unavailable)' : ''}
            </option>
          ))}
      </select>
    </Field>
  );
  const preview = renderProject(
    p,
    urls,
    true,
    document.querySelector<HTMLMetaElement>('meta[name=preview-nonce]')?.content,
  ).html;
  return (
    <main className={`studio ${fullscreen ? 'fullscreen' : ''} mobile-${mobileTab}`}>
      <header className="studio-header">
        <button
          className="icon-button"
          aria-label="Back to projects"
          onClick={() =>
            void run(async () => {
              await storage.saveProject(latest.current);
              await onBack();
            })
          }
        >
          <ArrowLeft size={19} />
        </button>
        <span className="studio-brand">
          <Layers size={20} />
        </span>
        <div className="project-title">
          <input
            aria-label="Project name"
            maxLength={100}
            value={p.title}
            onChange={(e) =>
              edit((p) => {
                p.title = e.target.value || 'Untitled space';
              })
            }
          />
          <span className={saveStatus === 'Save failed' ? 'error' : ''}>
            <span className="live-dot" />
            {saveStatus}
          </span>
        </div>
        <div className="studio-actions">
          <button
            className="icon-button"
            aria-label="Undo"
            disabled={!history.past.length}
            onClick={undo}
          >
            <Undo2 size={17} />
          </button>
          <button
            className="icon-button"
            aria-label="Redo"
            disabled={!history.future.length}
            onClick={redo}
          >
            <Redo2 size={17} />
          </button>
          {account ? (
            <button
              className="button outline small sync-button"
              disabled={working}
              onClick={() => void run(sync)}
            >
              <Cloud size={15} />
              <span>{p.cloud ? 'Sync changes' : 'Sync to cloud'}</span>
            </button>
          ) : (
            <span className="local-pill">
              <HardDrive size={13} /> Local project
            </span>
          )}
          <button
            className="button dark small"
            disabled={working}
            onClick={() =>
              void run(async () => {
                projectSchema.parse(p);
                await storage.saveProject(p);
                await safeExport(p);
              })
            }
          >
            <Download size={16} />
            <span>Export ZIP</span>
          </button>
        </div>
      </header>
      <aside className="studio-left">
        <div className="panel-tabs">
          {[
            ['sections', Layers],
            ['assets', FolderOpen],
            ['source', Code2],
          ].map(([name, Icon]) => {
            const I = Icon as typeof Layers;
            return (
              <button
                key={String(name)}
                className={leftTab === name ? 'active' : ''}
                onClick={() => setLeftTab(String(name))}
              >
                <I size={15} />
                {String(name)}
              </button>
            );
          })}
        </div>
        {leftTab === 'sections' ? (
          <>
            <div className="panel-heading">
              <h2>Your canvas</h2>
              <span>{p.config.sections.length + 1} blocks</span>
            </div>
            <p className="panel-help">A little structure for your big ideas.</p>
            <button
              className={`section-row ${selected === 'profile' ? 'selected' : ''}`}
              onClick={() => {
                setSelected('profile');
                setRightTab('content');
                setMobileTab('properties');
              }}
            >
              <span className="block-icon">
                <Image size={16} />
              </span>
              <span>
                <strong>Profile</strong>
                <small>The hello at the top</small>
              </span>
              <Chevron />
            </button>
            <div className="section-list">
              {p.config.sections.map((s, i) => (
                <div
                  className={`section-row ${selected === s.id ? 'selected' : ''}`}
                  key={s.id}
                  draggable
                  onDragStart={() => {
                    dragId.current = s.id;
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const source = p.config.sections.findIndex((x) => x.id === dragId.current);
                    if (source >= 0) move(dragId.current, i - source);
                  }}
                >
                  <GripVertical size={14} className="grip" />
                  <button
                    className="section-select"
                    onClick={() => {
                      setSelected(s.id);
                      setRightTab('content');
                      setMobileTab('properties');
                    }}
                  >
                    <span className="block-icon">
                      {s.type === 'links' ? (
                        <Link size={15} />
                      ) : s.type === 'image' ? (
                        <Image size={15} />
                      ) : (
                        <Type size={15} />
                      )}
                    </span>
                    <span>
                      <strong>{s.title || s.type}</strong>
                      <small>{s.type}</small>
                    </span>
                  </button>
                  <button
                    className="tiny-button"
                    aria-label={`Toggle ${s.title || s.type} visibility`}
                    onClick={() =>
                      change('sections', (sections) => {
                        sections[i].visible = !s.visible;
                      })
                    }
                  >
                    {s.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                  </button>
                </div>
              ))}
            </div>
            <button className="add-block" onClick={() => setShowAdd(!showAdd)}>
              <Plus size={16} /> Add a section
            </button>
            {showAdd && (
              <div className="block-picker">
                {types.map((type) => (
                  <button key={type} onClick={() => addSection(type)}>
                    {type}
                    <Plus size={12} />
                  </button>
                ))}
              </div>
            )}
            <div className="left-bottom">
              <span>
                <Shield /> ON THIS DEVICE
              </span>
              <p>Your ideas stay here until you choose to share them.</p>
              <button
                onClick={() =>
                  void run(async () => {
                    if (
                      confirm(
                        'Reset the visual design to the default template? Custom code and uploaded files are preserved. Undo is available.',
                      )
                    )
                      edit((project) => {
                        const config = newProject().config;
                        config.code = project.config.code;
                        project.config = config;
                      });
                  })
                }
              >
                Reset visual design
              </button>
            </div>
          </>
        ) : leftTab === 'assets' ? (
          <>
            <div className="panel-heading">
              <h2>Your files</h2>
              <span>{p.assets.length} assets</span>
            </div>
            <label className="upload-zone">
              <Upload size={23} />
              <strong>Add something personal</strong>
              <span>
                Images, GIFs, audio, video & fonts
                <br />
                Up to 100 MB per local file
              </span>
              <input
                type="file"
                accept={supported}
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void run(() => upload(f));
                  e.target.value = '';
                }}
              />
            </label>
            <p className="panel-help">
              Local copies always come first. Cloud quotas don’t limit your device.
            </p>
            {account && (
              <div style={{ padding: '0 18px' }}>
                <Toggle
                  label="Sync new files to cloud"
                  checked={syncNewFiles}
                  onChange={(value) => {
                    setSyncNewFiles(value);
                    void storage.setPreference('sync-new-files', value);
                  }}
                />
                <p className="fine-print">
                  Choose files below before saving this project to cloud. Existing cloud copies are
                  removed in Account & storage.
                </p>
              </div>
            )}
            {account && (
              <p className="cloud-usage">
                <Cloud size={13} /> {readableBytes(account.usedBytes)} /{' '}
                {readableBytes(account.limits.assetBytes)}
              </p>
            )}
            {p.assets.map((meta) => {
              const a = assets.find((a) => a.meta.id === meta.id),
                remote = account?.assets.some(
                  (remote) => remote.id === meta.id && remote.ready && remote.hash === a?.hash,
                );
              const status = !a?.blob
                ? 'Unavailable on this device'
                : remote
                  ? 'Synced to cloud'
                  : a.status === 'failed'
                    ? 'Synchronization failed'
                    : a.status === 'pending'
                      ? 'Synchronization pending'
                      : 'Stored on this device';
              return (
                <div className="editor-asset" key={meta.id}>
                  <div className="asset-thumb">
                    {meta.mime.startsWith('image/') && urls[meta.id] ? (
                      <img src={urls[meta.id]} alt="" />
                    ) : (
                      <FolderOpen size={22} />
                    )}
                  </div>
                  <strong>{meta.name}</strong>
                  <small>{readableBytes(meta.size)}</small>
                  <span
                    className={`asset-status ${!a?.blob ? 'missing' : remote ? 'synced' : 'local'}`}
                  >
                    {status}
                  </span>
                  {account && a && (
                    <Toggle
                      label="Allow cloud sync"
                      checked={a.syncEnabled !== false}
                      onChange={(value) =>
                        void run(async () => {
                          await storage.saveAsset({ ...a, syncEnabled: value });
                          setAssetTick((n) => n + 1);
                        })
                      }
                    />
                  )}
                  {!a?.blob && (
                    <p className="fine-print">
                      This file may only exist on another device. Re-upload the original to restore
                      its references.
                    </p>
                  )}
                  <div className="actions">
                    {account && a?.blob && a.syncEnabled !== false && p.cloud && !remote && (
                      <button
                        className="tiny-button"
                        onClick={() =>
                          void run(async () => {
                            await syncAsset(p.id, meta.id, await api<Account>('/me'));
                            await refreshAccount();
                            setAssetTick((n) => n + 1);
                          })
                        }
                      >
                        Sync file <Cloud size={12} />
                      </button>
                    )}
                    <label className="tiny-button">
                      {a?.blob ? 'Replace' : 'Re-upload'}
                      <Upload size={12} />
                      <input
                        type="file"
                        accept={supported}
                        hidden
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void run(() => upload(f, meta.id));
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button
                      className="tiny-button"
                      aria-label={`Remove local ${meta.name}`}
                      onClick={() => {
                        if (
                          confirm(
                            'Remove this file from this device? Cloud copies and project references remain.',
                          )
                        )
                          void run(async () => {
                            await storage.removeAsset(p.id, meta.id);
                            setAssetTick((n) => n + 1);
                          });
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                    <button
                      className="tiny-button"
                      title="Forget asset reference"
                      aria-label={`Forget ${meta.name} reference`}
                      onClick={() => {
                        if (
                          confirm(
                            'Forget this asset in the project manifest? Any components still using it will show placeholders. Cloud copies are managed separately.',
                          )
                        )
                          edit((project) => {
                            project.assets = project.assets.filter((x) => x.id !== meta.id);
                          });
                      }}
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </>
        ) : (
          <Suspense fallback={<p className="panel-help">Loading source editor…</p>}>
            <SourceEditor
              code={p.config.code}
              onChange={(type, value) =>
                change('code', (code) => {
                  code[type] = value;
                })
              }
            />
          </Suspense>
        )}
      </aside>
      <section className="preview-area">
        <div className="preview-toolbar">
          <span className="preview-label">
            <span className="live-dot" /> LIVE PREVIEW
          </span>
          <div className="viewport-controls">
            {[
              { label: 'Desktop', width: 1280, height: 800, Icon: Monitor },
              { label: 'Laptop', width: 900, height: 740, Icon: Laptop },
              { label: 'Tablet', width: 768, height: 1024, Icon: Tablet },
              { label: 'Mobile', width: 390, height: 844, Icon: Smartphone },
            ].map((v) => (
              <button
                className={`icon-button ${viewport.width === v.width ? 'active' : ''}`}
                key={v.label}
                aria-label={`${v.label} preview`}
                onClick={() => setViewport({ width: v.width, height: v.height })}
              >
                <v.Icon size={16} />
              </button>
            ))}
          </div>
          <button
            className="icon-button"
            aria-label={fullscreen ? 'Exit fullscreen preview' : 'Fullscreen preview'}
            onClick={() => setFullscreen(!fullscreen)}
          >
            {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
        <div className="preview-scroll" ref={previewContainer}>
          <div
            className="preview-frame"
            style={{
              width: viewport.width * Math.min(1, previewWidth / viewport.width),
              height: viewport.height * Math.min(1, previewWidth / viewport.width),
            }}
          >
            <iframe
              ref={iframe}
              key={p.id}
              title="Your website live preview"
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
              srcDoc={preview}
              style={{
                width: viewport.width,
                height: viewport.height,
                transform: `scale(${Math.min(1, previewWidth / viewport.width)})`,
                transformOrigin: 'top left',
              }}
            />
          </div>
        </div>
        <div className="preview-footer">
          <span>PREVIEW / YOUR EXPORTED WEBSITE</span>
          <label>
            <input
              aria-label="Custom preview width"
              type="number"
              min={280}
              max={2560}
              value={viewport.width}
              onChange={(e) =>
                setViewport((v) => ({
                  ...v,
                  width: Math.max(280, Math.min(2560, Number(e.target.value) || 280)),
                }))
              }
            />{' '}
            ×{' '}
            <input
              aria-label="Custom preview height"
              type="number"
              min={320}
              max={2560}
              value={viewport.height}
              onChange={(e) =>
                setViewport((v) => ({
                  ...v,
                  height: Math.max(320, Math.min(2560, Number(e.target.value) || 320)),
                }))
              }
            />
          </label>
        </div>
        {runtimeError && (
          <div className="preview-error" role="status">
            Preview script: {runtimeError}
            <button aria-label="Dismiss preview error" onClick={() => setRuntimeError('')}>
              <X size={13} />
            </button>
          </div>
        )}
      </section>
      <aside className="studio-right">
        <div className="panel-tabs">
          <button
            className={rightTab === 'content' ? 'active' : ''}
            onClick={() => setRightTab('content')}
          >
            <Type size={14} /> Content
          </button>
          <button
            className={rightTab === 'design' ? 'active' : ''}
            onClick={() => setRightTab('design')}
          >
            <Palette size={14} /> Design
          </button>
          <button
            className={rightTab === 'motion' ? 'active' : ''}
            onClick={() => setRightTab('motion')}
          >
            ✳ Motion
          </button>
        </div>
        <div className="properties">
          {rightTab === 'content' ? (
            selected === 'profile' ? (
              <>
                <div className="panel-heading">
                  <h2>A proper introduction.</h2>
                  <span>PROFILE</span>
                </div>
                <TextField
                  label="Display name"
                  value={p.config.profile.name}
                  max={100}
                  onChange={(v) =>
                    change('profile', (x) => {
                      x.name = v;
                    })
                  }
                />
                <TextField
                  label="Biography"
                  multiline
                  value={p.config.profile.bio}
                  onChange={(v) =>
                    change('profile', (x) => {
                      x.bio = v;
                    })
                  }
                />
                <TextField
                  label="Pronouns"
                  max={80}
                  value={p.config.profile.pronouns}
                  onChange={(v) =>
                    change('profile', (x) => {
                      x.pronouns = v;
                    })
                  }
                />
                <TextField
                  label="Custom information"
                  max={160}
                  value={p.config.profile.info}
                  onChange={(v) =>
                    change('profile', (x) => {
                      x.info = v;
                    })
                  }
                />
                <TextField
                  label="Status"
                  max={100}
                  value={p.config.profile.status}
                  onChange={(v) =>
                    change('profile', (x) => {
                      x.status = v;
                    })
                  }
                />
                <TextField
                  label="Badges"
                  max={180}
                  value={p.config.profile.badges}
                  onChange={(v) =>
                    change('profile', (x) => {
                      x.badges = v;
                    })
                  }
                />
                {assetSelect(
                  'Profile picture',
                  p.config.profile.avatar,
                  (v) =>
                    change('profile', (x) => {
                      x.avatar = v;
                    }),
                  'image/',
                )}
                {assetSelect(
                  'Profile banner',
                  p.config.profile.banner,
                  (v) =>
                    change('profile', (x) => {
                      x.banner = v;
                    }),
                  'image/',
                )}
                <Range
                  label="Picture size"
                  value={p.config.profile.avatarSize}
                  min={40}
                  max={220}
                  onChange={(v) =>
                    change('profile', (x) => {
                      x.avatarSize = v;
                    })
                  }
                />
                <Select
                  label="Picture shape"
                  options={['circle', 'rounded', 'square']}
                  value={p.config.profile.shape}
                  onChange={(v) =>
                    change('profile', (x) => {
                      x.shape = v;
                    })
                  }
                />
              </>
            ) : section ? (
              <>
                <div className="panel-heading">
                  <h2>Edit {section.type}</h2>
                  <span>SECTION</span>
                </div>
                <div className="section-tools">
                  <button
                    className="icon-button"
                    aria-label="Move section up"
                    onClick={() => move(section.id, -1)}
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label="Move section down"
                    onClick={() => move(section.id, 1)}
                  >
                    <ArrowDown size={15} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label="Duplicate section"
                    onClick={() =>
                      edit((project) => {
                        project.config.sections.push({ ...structuredClone(section), id: newId() });
                      })
                    }
                  >
                    <Copy size={15} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label="Delete section"
                    onClick={() => {
                      edit((project) => {
                        project.config.sections = project.config.sections.filter(
                          (x) => x.id !== section.id,
                        );
                      });
                      setSelected('profile');
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                <Toggle
                  label="Visible on website"
                  checked={section.visible}
                  onChange={(v) =>
                    sectionEdit((s) => {
                      s.visible = v;
                    })
                  }
                />
                {section.type !== 'divider' && (
                  <TextField
                    label="Heading / label"
                    max={160}
                    value={section.title}
                    onChange={(v) =>
                      sectionEdit((s) => {
                        s.title = v;
                      })
                    }
                  />
                )}{' '}
                {['text', 'image', 'contact', 'card', 'audio'].includes(section.type) && (
                  <TextField
                    label="Text / description"
                    multiline
                    value={section.body}
                    onChange={(v) =>
                      sectionEdit((s) => {
                        s.body = v;
                      })
                    }
                  />
                )}{' '}
                {['button', 'contact', 'embed', 'card'].includes(section.type) && (
                  <TextField
                    label={section.type === 'embed' ? 'YouTube or Spotify URL' : 'Destination URL'}
                    max={2048}
                    value={section.url}
                    onChange={(v) =>
                      sectionEdit((s) => {
                        s.url = v;
                      })
                    }
                  />
                )}{' '}
                {['image', 'audio'].includes(section.type) &&
                  assetSelect(
                    'Media file',
                    section.assetId,
                    (v) =>
                      sectionEdit((s) => {
                        s.assetId = v;
                      }),
                    section.type === 'image' ? 'image/' : 'audio/',
                  )}
                {['links', 'gallery', 'portfolio', 'skills'].includes(section.type) && (
                  <>
                    {section.items.map((item, i) => (
                      <div className="item-editor" key={item.id}>
                        <div className="row">
                          <span>ITEM {i + 1}</span>
                          <div className="actions">
                            <button
                              className="tiny-button"
                              aria-label={`Move item ${i + 1} up`}
                              onClick={() =>
                                sectionEdit((s) => {
                                  if (i > 0)
                                    [s.items[i], s.items[i - 1]] = [s.items[i - 1], s.items[i]];
                                })
                              }
                            >
                              <ArrowUp size={12} />
                            </button>
                            <button
                              className="tiny-button"
                              aria-label={`Move item ${i + 1} down`}
                              onClick={() =>
                                sectionEdit((s) => {
                                  if (i < s.items.length - 1)
                                    [s.items[i], s.items[i + 1]] = [s.items[i + 1], s.items[i]];
                                })
                              }
                            >
                              <ArrowDown size={12} />
                            </button>
                            <button
                              className="tiny-button"
                              aria-label={`Delete item ${i + 1}`}
                              onClick={() =>
                                sectionEdit((s) => {
                                  s.items.splice(i, 1);
                                })
                              }
                            >
                              <X size={12} />
                            </button>
                          </div>
                        </div>
                        {section.type === 'links' && (
                          <Field label="Social preset">
                            <select
                              value=""
                              onChange={(e) => {
                                const name = e.target.value;
                                sectionEdit((s) => {
                                  s.items[i].label = name;
                                  s.items[i].url = socialPresets[name];
                                });
                              }}
                            >
                              <option value="">Choose a platform…</option>
                              {Object.keys(socialPresets).map((s) => (
                                <option key={s}>{s}</option>
                              ))}
                            </select>
                          </Field>
                        )}
                        <TextField
                          label="Label"
                          max={160}
                          value={item.label}
                          onChange={(v) =>
                            sectionEdit((s) => {
                              s.items[i].label = v;
                            })
                          }
                        />
                        {section.type !== 'skills' && (
                          <>
                            <TextField
                              label="URL"
                              max={2048}
                              value={item.url}
                              onChange={(v) =>
                                sectionEdit((s) => {
                                  s.items[i].url = v;
                                })
                              }
                            />
                            <TextField
                              label="Description"
                              max={1000}
                              value={item.description}
                              onChange={(v) =>
                                sectionEdit((s) => {
                                  s.items[i].description = v;
                                })
                              }
                            />
                          </>
                        )}
                        {section.type === 'links' && (
                          <TextField
                            label="Icon / emoji"
                            max={20}
                            value={item.icon}
                            onChange={(v) =>
                              sectionEdit((s) => {
                                s.items[i].icon = v;
                              })
                            }
                          />
                        )}{' '}
                        {['gallery', 'portfolio'].includes(section.type) &&
                          assetSelect(
                            'Image',
                            item.assetId,
                            (v) =>
                              sectionEdit((s) => {
                                s.items[i].assetId = v;
                              }),
                            'image/',
                          )}
                      </div>
                    ))}
                    <button
                      className="add-block"
                      disabled={section.items.length >= 50}
                      onClick={() =>
                        sectionEdit((s) => {
                          s.items.push({
                            id: newId(),
                            label: 'New item',
                            url: '',
                            description: '',
                            icon: '↗',
                          });
                        })
                      }
                    >
                      <Plus size={15} /> Add item
                    </button>
                  </>
                )}
              </>
            ) : (
              <p>Select a section to edit its content.</p>
            )
          ) : rightTab === 'design' ? (
            <>
              <details open>
                <summary>Background</summary>
                <Select
                  label="Background type"
                  options={['solid', 'gradient', 'image', 'video']}
                  value={p.config.background.type}
                  onChange={(v) =>
                    change('background', (x) => {
                      x.type = v;
                    })
                  }
                />
                <Color
                  label="Base color"
                  value={p.config.background.color}
                  onChange={(v) =>
                    change('background', (x) => {
                      x.color = v;
                    })
                  }
                />
                {p.config.background.type === 'gradient' && (
                  <Color
                    label="Second color"
                    value={p.config.background.color2}
                    onChange={(v) =>
                      change('background', (x) => {
                        x.color2 = v;
                      })
                    }
                  />
                )}{' '}
                {['image', 'video'].includes(p.config.background.type) &&
                  assetSelect(
                    'Background file',
                    p.config.background.assetId,
                    (v) =>
                      change('background', (x) => {
                        x.assetId = v;
                      }),
                    p.config.background.type === 'image' ? 'image/' : 'video/',
                  )}
                <Range
                  label="Background blur"
                  value={p.config.background.blur}
                  min={0}
                  max={30}
                  onChange={(v) =>
                    change('background', (x) => {
                      x.blur = v;
                    })
                  }
                />
                <Color
                  label="Overlay color"
                  value={p.config.background.overlay}
                  onChange={(v) =>
                    change('background', (x) => {
                      x.overlay = v;
                    })
                  }
                />
                <Range
                  label="Overlay opacity"
                  value={p.config.background.opacity}
                  min={0}
                  max={1}
                  step={0.05}
                  unit=""
                  onChange={(v) =>
                    change('background', (x) => {
                      x.opacity = v;
                    })
                  }
                />
                <Select
                  label="Background position"
                  value={p.config.background.position}
                  options={['top', 'center', 'bottom']}
                  onChange={(v) =>
                    change('background', (x) => {
                      x.position = v;
                    })
                  }
                />
              </details>
              <details>
                <summary>Card & layout</summary>
                <div className="preset-buttons">
                  {['soft', 'minimal', 'glass', 'wide'].map((name) => (
                    <button
                      key={name}
                      onClick={() =>
                        change('layout', (x) => {
                          if (name === 'soft') {
                            x.radius = 28;
                            x.padding = 36;
                            x.cardOpacity = 0.85;
                          }
                          if (name === 'minimal') {
                            x.radius = 0;
                            x.borderWidth = 0;
                            x.shadow = 0;
                          }
                          if (name === 'glass') {
                            x.cardOpacity = 0.3;
                            x.glass = 20;
                            x.radius = 24;
                          }
                          if (name === 'wide') {
                            x.width = 900;
                            x.align = 'left';
                          }
                        })
                      }
                    >
                      {name}
                    </button>
                  ))}
                </div>
                <Select
                  label="Text alignment"
                  options={['left', 'center', 'right']}
                  value={p.config.layout.align}
                  onChange={(v) =>
                    change('layout', (x) => {
                      x.align = v;
                    })
                  }
                />
                <Select
                  label="Card position"
                  options={['top', 'center', 'bottom']}
                  value={p.config.layout.position}
                  onChange={(v) =>
                    change('layout', (x) => {
                      x.position = v;
                    })
                  }
                />
                {(
                  [
                    'width',
                    'mobileWidth',
                    'padding',
                    'gap',
                    'radius',
                    'borderWidth',
                    'shadow',
                    'glass',
                    'glow',
                  ] as const
                ).map((key) => (
                  <Range
                    key={key}
                    label={
                      {
                        width: 'Content width',
                        mobileWidth: 'Mobile content width',
                        padding: 'Padding',
                        gap: 'Section spacing',
                        radius: 'Corner radius',
                        borderWidth: 'Border width',
                        shadow: 'Shadow',
                        glass: 'Glass blur',
                        glow: 'Glow',
                      }[key]
                    }
                    value={p.config.layout[key]}
                    min={key === 'width' || key === 'mobileWidth' ? 280 : key === 'padding' ? 8 : 0}
                    max={
                      {
                        width: 1200,
                        mobileWidth: 800,
                        padding: 100,
                        gap: 80,
                        radius: 80,
                        borderWidth: 8,
                        shadow: 100,
                        glass: 30,
                        glow: 80,
                      }[key]
                    }
                    onChange={(v) =>
                      change('layout', (x) => {
                        x[key] = v;
                      })
                    }
                  />
                ))}
                <Color
                  label="Card color"
                  value={p.config.layout.cardColor}
                  onChange={(v) =>
                    change('layout', (x) => {
                      x.cardColor = v;
                    })
                  }
                />
                <Range
                  label="Card opacity"
                  value={p.config.layout.cardOpacity}
                  min={0}
                  max={1}
                  step={0.05}
                  unit=""
                  onChange={(v) =>
                    change('layout', (x) => {
                      x.cardOpacity = v;
                    })
                  }
                />
                <Color
                  label="Border color"
                  value={p.config.layout.border}
                  onChange={(v) =>
                    change('layout', (x) => {
                      x.border = v;
                    })
                  }
                />
              </details>
              <details>
                <summary>Typography & links</summary>
                <Select
                  label="Font family"
                  value={p.config.typography.font}
                  options={['sans', 'serif', 'mono']}
                  onChange={(v) =>
                    change('typography', (x) => {
                      x.font = v;
                    })
                  }
                />
                {assetSelect(
                  'Custom font',
                  p.config.typography.fontAsset,
                  (v) =>
                    change('typography', (x) => {
                      x.fontAsset = v;
                    }),
                  'font/',
                )}
                <Range
                  label="Text size"
                  value={p.config.typography.size}
                  min={12}
                  max={24}
                  onChange={(v) =>
                    change('typography', (x) => {
                      x.size = v;
                    })
                  }
                />
                <Color
                  label="Text color"
                  value={p.config.typography.color}
                  onChange={(v) =>
                    change('typography', (x) => {
                      x.color = v;
                    })
                  }
                />
                <Color
                  label="Accent / link color"
                  value={p.config.typography.accent}
                  onChange={(v) =>
                    change('typography', (x) => {
                      x.accent = v;
                    })
                  }
                />
                <p className="fine-print">
                  Link transparency, spacing, and rounding follow the card layout. Use custom CSS
                  for individual link styles.
                </p>
              </details>
              <details>
                <summary>Footer · free to remove</summary>
                <Toggle
                  label="Show footer"
                  checked={p.config.footer.visible}
                  onChange={(v) =>
                    change('footer', (x) => {
                      x.visible = v;
                    })
                  }
                />
                <TextField
                  label="Footer text / copyright"
                  max={240}
                  value={p.config.footer.text}
                  onChange={(v) =>
                    change('footer', (x) => {
                      x.text = v;
                    })
                  }
                />
                <TextField
                  label="Footer link"
                  max={2048}
                  value={p.config.footer.url}
                  onChange={(v) =>
                    change('footer', (x) => {
                      x.url = v;
                    })
                  }
                />
                <Color
                  label="Footer color"
                  value={p.config.footer.color}
                  onChange={(v) =>
                    change('footer', (x) => {
                      x.color = v;
                    })
                  }
                />
                <Range
                  label="Footer text size"
                  value={p.config.footer.size}
                  min={10}
                  max={30}
                  onChange={(v) =>
                    change('footer', (x) => {
                      x.size = v;
                    })
                  }
                />
              </details>
              <details>
                <summary>Click to enter</summary>
                <Toggle
                  label="Enable entrance screen"
                  checked={p.config.entrance.enabled}
                  onChange={(v) =>
                    change('entrance', (x) => {
                      x.enabled = v;
                    })
                  }
                />
                <TextField
                  label="Entrance text"
                  max={160}
                  value={p.config.entrance.text}
                  onChange={(v) =>
                    change('entrance', (x) => {
                      x.text = v;
                    })
                  }
                />
                <p className="fine-print">
                  Audio players require a user gesture. They never start automatically.
                </p>
              </details>
            </>
          ) : (
            <>
              <div className="panel-heading">
                <h2>A little life.</h2>
                <span>ANIMATION</span>
              </div>
              <p className="panel-help">Motion always respects reduced-motion preferences.</p>
              <Select
                label="Entrance animation"
                value={p.config.animation.type}
                options={['none', 'fade', 'slide', 'scale', 'float']}
                onChange={(v) =>
                  change('animation', (x) => {
                    x.type = v;
                  })
                }
              />
              <Range
                label="Duration"
                value={p.config.animation.duration}
                min={0.1}
                max={10}
                step={0.1}
                unit="s"
                onChange={(v) =>
                  change('animation', (x) => {
                    x.duration = v;
                  })
                }
              />
              <Range
                label="Delay"
                value={p.config.animation.delay}
                min={0}
                max={10}
                step={0.1}
                unit="s"
                onChange={(v) =>
                  change('animation', (x) => {
                    x.delay = v;
                  })
                }
              />
              <Range
                label="Intensity"
                value={p.config.animation.intensity}
                min={1}
                max={60}
                unit=""
                onChange={(v) =>
                  change('animation', (x) => {
                    x.intensity = v;
                  })
                }
              />
              <Select
                label="Easing"
                value={p.config.animation.easing}
                options={['ease', 'ease-in', 'ease-out', 'ease-in-out', 'linear']}
                onChange={(v) =>
                  change('animation', (x) => {
                    x.easing = v;
                  })
                }
              />
              {(['stagger', 'hover', 'text', 'gradient', 'particles', 'border'] as const).map(
                (key) => (
                  <Toggle
                    key={key}
                    label={
                      {
                        stagger: 'Stagger sections',
                        hover: 'Link hover lift',
                        text: 'Animated name',
                        gradient: 'Moving gradient',
                        particles: 'Background particles',
                        border: 'Animated border',
                      }[key]
                    }
                    checked={p.config.animation[key]}
                    onChange={(v) =>
                      change('animation', (x) => {
                        x[key] = v;
                      })
                    }
                  />
                ),
              )}
              <button
                className="button outline small"
                onClick={() => {
                  const frame = iframe.current;
                  if (frame) frame.srcdoc = preview;
                  setRuntimeError('');
                }}
              >
                Replay preview <ArrowUpRight size={14} />
              </button>
            </>
          )}
          {account && p.cloud && (
            <div className="editor-cloud">
              <Cloud size={16} />
              <p>
                Cloud revision {p.cloud.revision}
                <br />
                {account.active
                  ? `Expires ${new Date(account.retention.expiresAt).toLocaleString()}`
                  : 'Workspace inactive'}
              </p>
              <button
                className="text-link"
                onClick={() =>
                  void run(async () => {
                    if (
                      confirm(
                        'Download the cloud version? Your current local version will be preserved as a separate project.',
                      )
                    ) {
                      const incoming = await pullProject(p.id, await api<Account>('/me'));
                      setHistory({ past: [], present: incoming, future: [] });
                      setAssetTick((n) => n + 1);
                      notify(
                        'Cloud version loaded. Your earlier local version was kept as a separate copy.',
                      );
                    }
                  })
                }
              >
                Download cloud version <Download size={13} />
              </button>
            </div>
          )}
        </div>
      </aside>
      <nav className="mobile-studio-tabs">
        <button
          className={mobileTab === 'sections' ? 'active' : ''}
          onClick={() => setMobileTab('sections')}
        >
          <Layers size={17} /> Sections & files
        </button>
        <button
          className={mobileTab === 'preview' ? 'active' : ''}
          onClick={() => setMobileTab('preview')}
        >
          <Eye size={17} /> Preview
        </button>
        <button
          className={mobileTab === 'properties' ? 'active' : ''}
          onClick={() => setMobileTab('properties')}
        >
          <Palette size={17} /> Properties
        </button>
      </nav>
    </main>
  );
}
function Chevron() {
  return <ArrowUpRight size={13} />;
}
function Shield() {
  return <Check size={12} />;
}
