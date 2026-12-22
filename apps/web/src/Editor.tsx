import { SiteWorkspace, type SiteMode } from './components/SiteWorkspace';
import { componentsFor, createComponent } from '../../../packages/shared/src/components';
import {
  projectType,
  supportsCloud,
  homePage,
  expandToScratch,
  showcaseDisclaimer,
  typeLabels,
} from '../../../packages/shared/src/projects';
import { registerProjectFlush } from './flush';
import { MetadataControls } from './components/MetadataControls';
import { searchSettings } from './settings-index';
import { SaveStatus } from './components/SaveStatus';
import { ActionMenu } from './components/ActionMenu';
import { ProjectInformation } from './components/ProjectInformation';
import { useEditorLayout } from './components/useEditorLayout';
import './editor-layout.css';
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
  UserRound,
  List,
  SlidersHorizontal,
  Sparkles,
  Code2,
  AlignLeft,
  ArrowUp,
  ArrowLeft,
  ArrowDown,
  ArrowUpRight,
  Download,
  Undo2,
  Redo2,
  Plus,
  GripVertical,
  Trash2,
  Eye,
  EyeOff,
  Image,
  Type,
  Link,
  Cloud,
  HardDrive,
  Upload,
  Check,
  Layers,
  Palette,
  FolderOpen,
  X,
  Copy,
  MoreHorizontal,
  Info,
  BookOpen,
  Home,
  LogOut,
} from 'lucide-react';
import {
  newId,
  newProject,
  projectSchema,
  type LocalProject,
  type Config,
  type Section,
} from '../../../packages/shared/src/schema';
import { assetReferences } from '../../../packages/shared/src/assets';
import { projectColors } from '../../../packages/shared/src/colors';
import { animationKinds, siteButtonDefaults } from '../../../packages/shared/src/customization';
import { ColorPicker, PaletteContext } from './components/ColorPicker';
import { NumericInput } from './components/NumericInput';
import { AssetSelector } from './components/AssetSelector';
import { PreviewWorkspace } from './components/PreviewWorkspace';
import { PrivatePreviewDialog } from './components/PrivatePreviewDialog';
import { ButtonDesigner, SocialPresets, ControlRange } from './components/ButtonDesigner';
import { EffectsControls, GradientControls, TypographyControls } from './components/ExtraControls';
import * as storage from './storage';
import { type LocalAsset } from './storage';
import { type Account, api, syncAsset, pullProject } from './cloud';
import { checkFile, checkFileSize, supported } from './archive';
import { safeExport, readableBytes } from './actions';
const SourceEditor = lazy(() => import('./SourceEditor'));
type Props = {
  initial: LocalProject;
  account?: Account;
  notify: (s: string) => void;
  refreshAccount: () => Promise<void>;
  ensureConsent: () => Promise<Account | undefined>;
  onBack: () => Promise<void>;
  onNavigate: (to: string) => void;
  onLogout: () => void;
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
      <div className="range-row">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <NumericInput
          label={label}
          value={value}
          min={min}
          max={max}
          step={step}
          onCommit={onChange}
        />
      </div>
    </Field>
  );
}
function Color(props: { label: string; value: string; onChange: (value: string) => void }) {
  return <ColorPicker {...props} />;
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
  onNavigate,
  onLogout,
}: Props) {
  const [history, setHistory] = useState<{
    past: LocalProject[];
    present: LocalProject;
    future: LocalProject[];
  }>({ past: [], present: initial, future: [] });
  const { root, compact } = useEditorLayout();
  const [showInformation, setShowInformation] = useState(false);
  const p = history.present;
  const type = projectType(p);
  const site = !!p.config.pages;
  const cloudAvailable = supportsCloud(p);
  const [pageId, setPageId] = useState<string | undefined>(homePage(initial)?.id);
  const activePageId = p.config.pages?.some((page) => page.id === pageId)
    ? pageId
    : homePage(p)?.id;
  const latest = useRef(p);
  latest.current = p;
  const [selected, setSelected] = useState(initial.config.pages ? '' : 'profile'),
    [mobileTab, setMobileTab] = useState(
      initial.config.pages || sessionStorage.getItem('openfolio-workspace')
        ? 'controls'
        : 'preview',
    ),
    [fullscreen, setFullscreen] = useState(false),
    [saveStatus, setSaveStatus] = useState('Saved locally'),
    [working, setWorking] = useState(false),
    [assets, setAssets] = useState<LocalAsset[]>([]),
    [urls, setUrls] = useState<Record<string, string>>({}),
    [assetTick, setAssetTick] = useState(0),
    [unreadableMedia, setUnreadableMedia] = useState<string[]>([]),
    [runtimeError, setRuntimeError] = useState(''),
    [showAdd, setShowAdd] = useState(false),
    [showPrivatePreview, setShowPrivatePreview] = useState(false);
  const iframe = useRef<HTMLIFrameElement>(null),
    dragId = useRef('');
  useEffect(() => {
    if (!fullscreen) return;
    const exit = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', exit);
    return () => window.removeEventListener('keydown', exit);
  }, [fullscreen]);
  const mediaCache = useRef<storage.PreviewAssetCache>(new Map());
  const [category, setCategory] = useState(() =>
      sessionStorage.getItem('openfolio-workspace') === 'assets'
        ? 'assets'
        : initial.config.pages
          ? 'components'
          : 'profile',
    ),
    [settingsSearch, setSettingsSearch] = useState(''),
    [assetSearch, setAssetSearch] = useState('');
  const [navGroups, setNavGroups] = useState<Record<string, boolean>>({
    Customize: true,
    'Appearance & effects': false,
    'Project management': true,
  });
  const [disclosuresReady, setDisclosuresReady] = useState(false);
  const disclosures = useRef<Record<string, boolean>>({});
  useEffect(() => {
    void storage
      .preference<Record<string, boolean>>('editor-navigation-groups', {})
      .then((v) => setNavGroups((old) => ({ ...old, ...v })));
    void storage.preference<Record<string, boolean>>('editor-disclosures', {}).then((v) => {
      disclosures.current = v;
      setDisclosuresReady(true);
    });
  }, []);
  const siteMode: SiteMode =
    category === 'pages'
      ? 'pages'
      : category === 'navigation'
        ? 'navigation'
        : category === 'footer'
          ? 'siteFooter'
          : 'components';
  const purposePanel =
    category === 'components' ||
    (site && ['overview', 'sections', 'pages', 'navigation', 'footer'].includes(category));
  const leftTab = purposePanel
    ? 'site'
    : category === 'assets'
      ? 'assets'
      : category === 'code'
        ? 'source'
        : 'sections';
  const rightTab = ['background', 'layout', 'typography', 'footer'].includes(category)
    ? 'design'
    : ['animations', 'effects'].includes(category)
      ? 'motion'
      : 'content';
  const panelScroll = useRef<Record<string, number>>({});
  const panelDetails = useRef<Record<string, Record<string, boolean>>>({});
  const leftScroll = useRef<Record<string, number>>({});
  const [syncNewFiles, setSyncNewFiles] = useState(true);
  useEffect(() => {
    void storage.preference('sync-new-files', true).then(setSyncNewFiles);
  }, []);
  useEffect(() => {
    sessionStorage.removeItem('openfolio-workspace');
  }, []);
  useEffect(() => {
    const update = () => setAssetTick((n) => n + 1);
    window.addEventListener('project-storage', update);
    return () => window.removeEventListener('project-storage', update);
  }, []);
  useEffect(() => registerProjectFlush(() => storage.saveProject(latest.current)), []);
  const itemDrag = useRef('');
  const manifestKey = JSON.stringify(p.assets);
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
  const edit = (recipe: (project: LocalProject) => void) => {
    const next = structuredClone(latest.current);
    recipe(next);
    next.updatedAt = new Date().toISOString();
    latest.current = next;
    setHistory((h) => ({ past: [...h.past, h.present].slice(-60), present: next, future: [] }));
  };
  const change = <K extends keyof Config>(key: K, recipe: (part: Config[K]) => void) =>
    edit((project) => recipe(project.config[key]));
  const setCloud = (cloud: LocalProject['cloud']) => {
    latest.current = { ...latest.current, cloud };
    setHistory((h) => ({ ...h, present: { ...h.present, cloud } }));
  };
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
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>,
      attempts = 0;
    const read = async () => {
      try {
        const result = await storage.loadPreviewAssets(p, {
          signal: controller.signal,
          cache: mediaCache.current,
        });
        if (controller.signal.aborted) return;
        setAssets(result.assets);
        setUrls(result.urls);
        setUnreadableMedia(result.unreadable.map((meta) => meta.name));
        if (!result.unreadable.length) return;
      } catch {
        if (controller.signal.aborted) return;
        setUnreadableMedia(['Browser media storage']);
      }
      timer = setTimeout(() => void read(), Math.min(4000, 250 * 2 ** Math.min(attempts++, 4)));
    };
    void read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [p.id, manifestKey, assetTick]);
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
  const layoutKeys = [
    'width',
    'mobileWidth',
    'padding',
    'gap',
    'radius',
    'borderWidth',
    'shadow',
    'glass',
    'glow',
  ] as const;
  const layoutControl = (key: (typeof layoutKeys)[number]) => (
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
          width: 2400,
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
  );
  const categories = [
    ['components', 'Components', 'library hero features gallery FAQ team content'],
    ...(site
      ? [
          ['pages', 'Pages', 'home about contact metadata multi-page'],
          ['navigation', 'Navigation', 'website logo menu page links'],
        ]
      : []),
    ['overview', 'Overview', 'sections components'],
    [
      'profile',
      'Profile',
      'avatar picture banner name bio crop pronouns information status badges size shape',
    ],
    [
      'background',
      'Background',
      'image video gradient stops color opacity overlay blur direction position gif',
    ],
    ['social', 'Social links', 'platform icons'],
    [
      'buttons',
      'Buttons',
      'label URL hover style icon border opacity radius width height padding alignment glow shadow new tab',
    ],
    [
      'layout',
      'Layout',
      'card padding width height alignment margin border radius shadow glow transparency columns position',
    ],
    [
      'typography',
      'Typography',
      'font family weight text spacing letter line height shadow gradient alignment custom',
    ],
    [
      'animations',
      'Animations',
      'fade slide blur pulse typing rotate shimmer stagger duration delay intensity speed direction easing replay',
    ],
    ['effects', 'Effects', 'particles stars cursor tilt parallax glow'],
    ['footer', 'Footer', 'branding copyright'],
    ['sections', 'Sections', 'components blocks reorder'],
    ['assets', 'Assets', 'files uploads library'],
    ['settings', 'Website settings', 'entrance screen save information backup'],
    [
      'metadata',
      'Metadata & embeds',
      'website settings embed favicon title description deployment',
    ],
    ['code', 'Source code', 'HTML CSS JavaScript'],
  ].filter(
    ([id]) =>
      !(site && ['overview', 'sections', 'social', 'buttons'].includes(id)) &&
      !(
        type === 'showcase' &&
        ['profile', 'social', 'buttons', 'animations', 'effects', 'settings'].includes(id)
      ),
  );
  const groups = [
    {
      name: 'Customize',
      ids: [
        'overview',
        'components',
        'profile',
        'background',
        'social',
        'buttons',
        'layout',
        'typography',
      ],
    },
    { name: 'Appearance & effects', ids: ['animations', 'effects', 'footer'] },
    {
      name: 'Project management',
      ids: ['pages', 'navigation', 'sections', 'assets', 'settings', 'metadata', 'code'],
    },
  ];
  const icons: Record<string, typeof Layers> = {
    components: Layers,
    pages: List,
    navigation: Link,
    overview: Layers,
    profile: UserRound,
    background: Image,
    social: Link,
    buttons: ArrowUpRight,
    layout: AlignLeft,
    typography: Type,
    animations: Sparkles,
    effects: Palette,
    footer: Type,
    sections: List,
    assets: FolderOpen,
    settings: SlidersHorizontal,
    metadata: Image,
    code: Code2,
  };
  const chooseCategory = (next: string) => {
    if (site && ['overview', 'sections'].includes(next)) next = 'components';
    const group = groups.find((g) => g.ids.includes(next));
    if (group) setNavGroups((old) => ({ ...old, [group.name]: true }));
    const panel = document.querySelector('.studio-right');
    if (panel) {
      panelScroll.current[category] = panel.scrollTop;
      panelDetails.current[category] = Object.fromEntries(
        [...panel.querySelectorAll('details')].map((node) => [
          node.querySelector('summary')?.textContent || '',
          node.open,
        ]),
      );
    }
    const left = document.querySelector('.studio-left');
    if (left) leftScroll.current[category] = left.scrollTop;
    setCategory(next);

    if (next === 'profile') setSelected('profile');
    if (next === 'social' || next === 'buttons') {
      const type = next === 'social' ? 'links' : 'button';
      setSelected(
        p.config.sections.find((s) => s.id === selected && s.type === type)?.id ||
          p.config.sections.find((s) => s.type === type)?.id ||
          'empty',
      );
    }
    setMobileTab('controls');
  };
  useEffect(() => {
    const panel = document.querySelector<HTMLElement>('.studio-right');
    if (panel) panel.scrollTop = panelScroll.current[category] || 0;
    const left = document.querySelector('.studio-left');
    if (left) left.scrollTop = leftScroll.current[category] || 0;
    document.querySelectorAll<HTMLDetailsElement>('.properties details').forEach((node) => {
      const key = node.querySelector('summary')?.textContent || '';
      const remembered =
        panelDetails.current[category]?.[key] ?? disclosures.current[`${category}:${key}`];
      if (remembered !== undefined) node.open = remembered;
      else if (node.dataset.group === category) node.open = true;
    });
  }, [category, rightTab, disclosuresReady]);
  useEffect(() => {
    const panel = document.querySelector('.properties');
    const changed = (event: Event) => {
      const node = event.target;
      if (!disclosuresReady || !(node instanceof HTMLDetailsElement)) return;
      const key = `${category}:${node.querySelector('summary')?.textContent || ''}`;
      disclosures.current[key] = node.open;
      void storage.setPreference('editor-disclosures', disclosures.current);
    };
    panel?.addEventListener('toggle', changed, true);
    return () => panel?.removeEventListener('toggle', changed, true);
  }, [category, rightTab, disclosuresReady]);
  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => {
      if (saveStatus === 'Saving…' || saveStatus === 'Save failed') {
        event.preventDefault();
        event.returnValue = 'Unsaved local changes';
      }
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [saveStatus]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || (event.target as HTMLElement).closest('.cm-editor'))
        return;
      if (event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      }
      if (event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
      }
      if (event.key.toLowerCase() === 'd') {
        const component = latest.current.config.sections.find((s) => s.id === selected);
        if (component) {
          event.preventDefault();
          edit((project) =>
            project.config.sections.push({ ...structuredClone(component), id: newId() }),
          );
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [selected]);
  const selectPreview = (id: string) => {
    if (['profile', 'avatar', 'name'].includes(id)) {
      chooseCategory('profile');
      if (id === 'avatar')
        setTimeout(
          () =>
            document
              .querySelector<HTMLElement>('.studio-right .asset-selector')
              ?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
          0,
        );
      if (id === 'name')
        setTimeout(
          () => document.querySelector<HTMLInputElement>('.studio-right input')?.focus(),
          0,
        );
      return;
    }
    if (['background', 'layout', 'footer'].includes(id)) {
      chooseCategory(id);
      return;
    }
    const [sectionId, itemId] = id.split(':');
    const component = [
      ...p.config.sections,
      ...(p.config.pages || []).flatMap((page) => page.sections),
    ].find((s) => s.id === sectionId);
    if (!component || (itemId && !component.items.some((item) => item.id === itemId))) return;
    chooseCategory(
      site
        ? 'components'
        : component.type === 'button'
          ? 'buttons'
          : component.type === 'links'
            ? 'social'
            : 'overview',
    );
    setSelected(sectionId);
    if (itemId)
      setTimeout(
        () =>
          document
            .querySelector<HTMLElement>(`[data-item-id="${itemId}"]`)
            ?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
        0,
      );
  };
  const permanentDelete = async (id: string) => {
    const refs = assetReferences(latest.current, id);
    if (
      !confirm(
        `Permanently delete this project asset? ${refs.length ? `It is used by: ${refs.join(', ')}. All these references will be cleared.` : 'It is not used by any component.'} This removes its local file and cannot be undone. Other local projects are kept.`,
      )
    )
      return;
    const removeCloud =
      !!(account && latest.current.cloud) &&
      confirm(
        'Also remove the synchronized cloud copy? Copies used by other cloud projects will be retained.',
      );
    const next = await storage.deleteProjectAsset(latest.current, id, removeCloud);
    latest.current = next;
    setHistory({ past: [], present: next, future: [] });
    setAssetTick((n) => n + 1);
    notify(
      removeCloud
        ? 'Asset deleted locally. Cloud removal is queued and will resume when connected; shared copies are protected.'
        : 'Asset deleted. Its references, preview, and local backup state were updated.',
    );
  };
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
    edit((project) => project.config.sections.push({ ...createComponent(type), id }));
    setSelected(id);
    setShowAdd(false);
    setCategory(type === 'button' ? 'buttons' : type === 'links' ? 'social' : 'overview');
    setMobileTab('controls');
  };
  const sync = async () => {
    if (!cloudAvailable) throw new Error(showcaseDisclaimer);
    const a = await ensureConsent();
    if (!a) return;
    const snapshot = await storage.saveProject(
      {
        ...latest.current,
        cloud: { revision: 0, generation: a.generation, hash: '' },
      },
      { enableCloud: true },
    );
    setCloud(snapshot.cloud);
    notify('Cloud saving enabled. Changes and eligible files now save automatically.');
  };
  const upload = async (file: File, replaceId?: string) => {
    if (replaceId && latest.current.deletedAssetIds?.includes(replaceId))
      throw new Error('This asset was permanently deleted. Upload it as a new file instead.');
    // Snapshot the selected file before later awaits or input resets can leave
    // Safari holding a native file handle that cannot be persisted again.
    checkFileSize(file);
    const bytes = await storage.readBlobBytes(file);
    const original = new Blob([bytes], { type: file.type });
    const mime = await checkFile(original, file.name);
    const previous = replaceId ? await storage.getAsset(p.id, replaceId) : undefined;
    const syncEnabled = cloudAvailable && (previous?.syncEnabled ?? syncNewFiles);
    const hash = await storage.fingerprint(original);
    const versioned = !!(
      replaceId &&
      previous?.blob &&
      previous.hash !== hash &&
      account?.assets.some((a) => a.id === replaceId)
    );
    const meta = {
      id: versioned ? newId() : replaceId || newId(),
      name: file.name.slice(0, 180),
      mime,
      size: file.size,
      hash,
    };
    await storage.saveAsset({
      key: `${p.id}:${meta.id}`,
      projectId: p.id,
      meta,
      blob: new Blob([bytes], { type: mime }),
      status: 'local',
      syncEnabled,
      hash,
    });
    if (latest.current.deletedAssetIds?.includes(meta.id)) {
      await storage.removeAsset(p.id, meta.id);
      throw new Error('Asset was deleted during upload. Upload a new copy instead.');
    }
    const next = structuredClone(latest.current);
    next.assets = next.assets.filter((a) => a.id !== meta.id);
    next.assets.push(meta);
    next.updatedAt = new Date().toISOString();
    edit((project) => {
      if (versioned && replaceId) {
        const remap = (value: unknown): unknown =>
          Array.isArray(value)
            ? value.map(remap)
            : value && typeof value === 'object'
              ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, remap(v)]))
              : value === replaceId
                ? meta.id
                : value;
        project.config = remap(project.config) as Config;
      }
      project.assets = next.assets.filter((a) => !versioned || a.id !== replaceId);
    });
    await storage.saveProject(latest.current);
    setAssetTick((n) => n + 1);
    return meta.id;
  };
  const assetSelect = (
    label: string,
    id: string | undefined,
    onChange: (id: string | undefined) => void,
    kind = '',
  ) => (
    <AssetSelector
      label={label}
      value={id}
      kind={kind}
      assets={p.assets}
      urls={urls}
      onChange={onChange}
      onUpload={(file) => upload(file)}
      status={
        account?.assets.some(
          (a) => a.id === id && a.ready && a.hash === assets.find((l) => l.meta.id === id)?.hash,
        )
          ? 'Synced to cloud'
          : urls[id || '']
            ? 'Stored on this device'
            : 'Unavailable on this device'
      }
    />
  );
  const leftControls =
    !!purposePanel || ['overview', 'sections', 'assets', 'code'].includes(category);
  const secondaryActions = (
    <>
      {type !== 'scratch' && (
        <button
          role={compact ? 'menuitem' : undefined}
          className="tiny-button expand-builder"
          onClick={() => {
            if (
              confirm(
                'Expand to From Scratch? All content, assets, design settings and custom code are kept. The page layout may differ. Existing cloud links continue syncing; local projects need a separate cloud opt-in. No cloud copy is deleted.',
              )
            ) {
              edit((project) => Object.assign(project, expandToScratch(project)));
              setCategory('components');
              setSelected('');
              setMobileTab('controls');
            }
          }}
        >
          Expand builder
        </button>
      )}

      <button
        role={compact ? 'menuitem' : undefined}
        className="button outline small private-preview-button"
        aria-label="Open private preview"
        disabled={working}
        onClick={() => setShowPrivatePreview(true)}
      >
        <ArrowUpRight size={16} />
        <span>Private preview</span>
      </button>
      <button
        role={compact ? 'menuitem' : undefined}
        className="icon-button"
        aria-label="Undo"
        disabled={!history.past.length}
        onClick={undo}
      >
        <Undo2 size={17} />
        {compact && <span>Undo</span>}
      </button>
      <button
        role={compact ? 'menuitem' : undefined}
        className="icon-button"
        aria-label="Redo"
        disabled={!history.future.length}
        onClick={redo}
      >
        <Redo2 size={17} />
        {compact && <span>Redo</span>}
      </button>
      {account && cloudAvailable && !p.cloud ? (
        <button
          role={compact ? 'menuitem' : undefined}
          className="button outline small sync-button"
          aria-label="Enable cloud saving"
          disabled={working}
          onClick={() => void run(sync)}
        >
          <Cloud size={15} />
          <span>{'Enable cloud saving'}</span>
        </button>
      ) : (
        !compact && (
          <span className="local-pill">
            <HardDrive size={13} />{' '}
            {p.cloud ? 'Cloud linked' : type === 'showcase' ? 'Local only' : 'Local project'}
          </span>
        )
      )}
      <button
        role={compact ? 'menuitem' : undefined}
        className="button outline small backup-button"
        aria-label="Download Project Backup"
        disabled={working}
        onClick={() =>
          void run(async () => {
            const snapshot = await storage.saveProject(latest.current);
            await safeExport(snapshot, true);
          })
        }
      >
        Project Backup
      </button>
    </>
  );
  return (
    <PaletteContext.Provider value={projectColors(p.config)}>
      <main
        ref={root}
        id="editor-main"
        data-compact={compact}
        tabIndex={-1}
        data-category={category}
        data-workspace={leftTab}
        data-control-panel={leftControls ? 'left' : 'right'}
        className={`studio ${fullscreen ? 'fullscreen' : ''} mobile-${mobileTab}`}
      >
        <header className="studio-header">
          <button
            className="button outline small studio-dashboard"
            aria-label="Dashboard"
            title="Open Dashboard"
            onClick={() =>
              void run(async () => {
                await storage.saveProject(latest.current);
                await onBack();
              })
            }
          >
            {compact ? <ArrowLeft size={21} /> : <Layers size={16} />}
            <span>Dashboard</span>
          </button>
          <div className="project-title">
            <input
              aria-label="Project name"
              maxLength={100}
              value={p.title}
              onBlur={() => {
                if (!latest.current.title.trim())
                  edit((p) => {
                    p.title = 'Untitled space';
                  });
              }}
              onChange={(e) =>
                edit((p) => {
                  p.title = e.target.value;
                })
              }
            />
            <span className="project-type-label">
              {typeLabels[type]}
              {type === 'showcase' ? ' · Local only' : ''}
            </span>
            <SaveStatus id={p.id} local={saveStatus} account={account} compact={compact} />
          </div>
          {compact ? (
            <div className="compact-project-actions">
              <button
                className="button dark small studio-export"
                aria-label="Export Website"
                title="Export Website"
                disabled={working}
                onClick={() =>
                  void run(async () => {
                    projectSchema.parse(latest.current);
                    const snapshot = await storage.saveProject(latest.current);
                    await safeExport(snapshot);
                  })
                }
              >
                <Download size={16} />
                <span>Export Website</span>
              </button>
              <ActionMenu
                label="Project actions"
                trigger={<MoreHorizontal size={21} />}
                className="project-actions-menu"
              >
                {secondaryActions}
                <button role="menuitem" onClick={() => setShowInformation(true)}>
                  <Info size={17} />
                  Project information
                </button>
                <button role="menuitem" onClick={() => onNavigate('/')}>
                  <Home size={17} />
                  Home
                </button>
                <button role="menuitem" onClick={() => onNavigate('/docs')}>
                  <BookOpen size={17} />
                  Documentation
                </button>
                <button
                  role="menuitem"
                  onClick={() => onNavigate(account ? '/account' : '/signin')}
                >
                  <UserRound size={17} />
                  {account ? 'Account Settings' : 'Sign In'}
                </button>
                {account && (
                  <button role="menuitem" onClick={onLogout}>
                    <LogOut size={17} />
                    Log Out
                  </button>
                )}
              </ActionMenu>
            </div>
          ) : (
            <div className="studio-actions">
              {secondaryActions}
              <button
                className="button dark small studio-export"
                aria-label="Export Website"
                title="Export Website"
                disabled={working}
                onClick={() =>
                  void run(async () => {
                    projectSchema.parse(latest.current);
                    const snapshot = await storage.saveProject(latest.current);
                    await safeExport(snapshot);
                  })
                }
              >
                <Download size={16} />
                <span>Export Website</span>
              </button>
            </div>
          )}
        </header>
        {showInformation && (
          <ProjectInformation
            project={p}
            account={account}
            local={saveStatus}
            close={() => setShowInformation(false)}
          />
        )}
        {showPrivatePreview && (
          <PrivatePreviewDialog
            projectId={p.id}
            account={account}
            save={() => storage.saveProject(latest.current)}
            close={() => setShowPrivatePreview(false)}
          />
        )}
        <nav
          className="category-navigation"
          aria-label="Editor categories"
          hidden={fullscreen || (compact && mobileTab !== 'categories')}
        >
          <input
            aria-label="Search settings"
            placeholder="Search settings…"
            value={settingsSearch}
            onChange={(e) => setSettingsSearch(e.target.value)}
          />
          {settingsSearch.trim() && (
            <div className="settings-results" role="list" aria-label="Settings search results">
              {searchSettings(settingsSearch)
                .filter((result) => categories.some(([id]) => id === result.category))
                .map((result) => (
                  <button
                    key={result.category + result.label}
                    onClick={() => {
                      chooseCategory(result.category);
                      setSettingsSearch('');
                      setTimeout(() => {
                        const labels = [
                          ...document.querySelectorAll<HTMLElement>(
                            '.studio-right .field label, .studio-right label.field, .studio-right label.toggle',
                          ),
                        ];
                        const label = labels.find((n) =>
                          (n.textContent || '')
                            .trim()
                            .toLowerCase()
                            .startsWith(result.label.toLowerCase()),
                        );
                        if (label) {
                          let node: HTMLElement | null = label;
                          while (node) {
                            if (node instanceof HTMLDetailsElement) node.open = true;
                            node = node.parentElement;
                          }
                          label.scrollIntoView({ block: 'center', behavior: 'smooth' });
                          const control =
                            label instanceof HTMLLabelElement && label.htmlFor
                              ? document.getElementById(label.htmlFor)
                              : label.querySelector('input,textarea,select,button') ||
                                label.parentElement?.querySelector('input,textarea,select,button');
                          const named = [
                            ...document.querySelectorAll<HTMLElement>(
                              '.studio-right input[aria-label],.studio-right textarea[aria-label],.studio-right select[aria-label]',
                            ),
                          ].find(
                            (n) =>
                              n.getAttribute('aria-label')?.toLowerCase() ===
                              result.label.toLowerCase(),
                          );
                          const focusable =
                            named ||
                            (control?.matches('input,textarea,select,button')
                              ? control
                              : control?.querySelector('input,textarea,select,button'));
                          (focusable as HTMLElement | null)?.focus({ preventScroll: true });
                          label.classList.add('setting-highlight');
                          setTimeout(() => label.classList.remove('setting-highlight'), 1600);
                        } else {
                          const named = [
                            ...document.querySelectorAll<HTMLElement>('.studio-right [aria-label]'),
                          ].find((n) => n.getAttribute('aria-label') === result.label);
                          if (named) {
                            let node: HTMLElement | null = named;
                            while (node) {
                              if (node instanceof HTMLDetailsElement) node.open = true;
                              node = node.parentElement;
                            }
                            named.scrollIntoView({ block: 'center' });
                            named.focus();
                          } else
                            notify(
                              result.category === 'buttons'
                                ? 'Add or select a button to edit this setting.'
                                : `Open ${result.label} after selecting its media type or mode in this category.`,
                            );
                        }
                      }, 100);
                    }}
                  >
                    {result.label}
                    <small>{result.category}</small>
                  </button>
                ))}
              {!searchSettings(settingsSearch).filter((result) =>
                categories.some(([id]) => id === result.category),
              ).length && <p>No matching settings.</p>}
            </div>
          )}
          <div className="category-options">
            {groups.map((group) => (
              <details
                className="navigation-group"
                key={group.name}
                open={navGroups[group.name]}
                onToggle={(event) => {
                  const open = event.currentTarget.open;
                  if (navGroups[group.name] === open) return;
                  setNavGroups((old) => {
                    const next = { ...old, [group.name]: open };
                    void storage.setPreference('editor-navigation-groups', next);
                    return next;
                  });
                }}
              >
                <summary>{group.name}</summary>
                <div role="group" aria-label={group.name}>
                  {categories
                    .filter(([id]) => group.ids.includes(id))
                    .map(([id, label]) => {
                      const Icon = icons[id] || Layers;
                      return (
                        <button
                          key={id}
                          aria-pressed={category === id}
                          aria-current={category === id ? 'page' : undefined}
                          className={category === id ? 'active' : ''}
                          onClick={() => chooseCategory(id)}
                        >
                          <Icon size={16} />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                </div>
              </details>
            ))}
          </div>
        </nav>
        <aside
          className="studio-left"
          hidden={fullscreen || !leftControls || (compact && mobileTab !== 'controls')}
        >
          <button className="category-back" onClick={() => setMobileTab('categories')}>
            ← All categories
          </button>
          {leftTab === 'site' ? (
            <SiteWorkspace
              project={p}
              pageId={activePageId}
              onPage={(id) => {
                setPageId(id);
                setSelected('');
              }}
              mode={siteMode}
              selected={selected}
              select={setSelected}
              edit={edit}
              assetSelect={assetSelect}
              category={chooseCategory}
            />
          ) : leftTab === 'sections' ? (
            <>
              <div className="panel-heading">
                <h2>Your canvas</h2>
                <span>{p.config.sections.length + 1} blocks</span>
              </div>
              <div className="quick-add">
                <button
                  onClick={() => {
                    addSection('button');
                    setCategory('buttons');
                  }}
                >
                  + Add Button
                </button>
                <button
                  onClick={() => {
                    addSection('links');
                    setCategory('social');
                  }}
                >
                  + Add Social Link
                </button>
              </div>
              <button
                className={`section-row ${selected === 'profile' ? 'selected' : ''}`}
                onClick={() => {
                  setSelected('profile');
                  setCategory('profile');
                  setMobileTab('controls');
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
                        setCategory(
                          s.type === 'button'
                            ? 'buttons'
                            : s.type === 'links'
                              ? 'social'
                              : 'overview',
                        );
                        setMobileTab('controls');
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
                  {componentsFor(type)
                    .filter((d) => !['profile', 'navigation', 'siteFooter'].includes(d.type))
                    .map((definition) => (
                      <button
                        key={definition.type}
                        onClick={() => {
                          if (
                            ['experience', 'education', 'columns', 'spacer'].includes(
                              definition.type,
                            )
                          ) {
                            const component = createComponent(definition.type);
                            edit((p) => p.config.sections.push(component));
                            chooseCategory('components');
                            setSelected(component.id);
                          } else addSection(definition.type);
                        }}
                      >
                        {definition.name}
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
                          config.projectType = project.config.projectType;
                          config.pages = project.config.pages;
                          config.navigation = project.config.navigation;
                          config.siteFooter = project.config.siteFooter;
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
              <input
                className="asset-search"
                aria-label="Search assets"
                placeholder="Search files…"
                value={assetSearch}
                onChange={(e) => setAssetSearch(e.target.value)}
              />
              <label
                className="upload-zone"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files[0];
                  if (file)
                    void run(async () => {
                      await upload(file);
                    });
                }}
              >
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
                    if (f)
                      void run(async () => {
                        await upload(f);
                      });
                    e.target.value = '';
                  }}
                />
              </label>
              {type === 'showcase' && <p className="panel-help">{showcaseDisclaimer}</p>}
              <p className="panel-help">
                Local copies always come first. Cloud quotas don’t limit your device.
              </p>
              {account && cloudAvailable && (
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
                    Choose files below before saving this project to cloud. Existing cloud copies
                    are removed in Account & storage.
                  </p>
                </div>
              )}
              {account && cloudAvailable && (
                <p className="cloud-usage">
                  <Cloud size={13} /> {readableBytes(account.usedBytes)} /{' '}
                  {readableBytes(account.limits.assetBytes)}
                </p>
              )}
              {p.assets
                .filter((meta) => meta.name.toLowerCase().includes(assetSearch.toLowerCase()))
                .map((meta) => {
                  const a = assets.find((a) => a.meta.id === meta.id),
                    remote =
                      account?.generation === p.cloud?.generation &&
                      account?.assets.some(
                        (remote) =>
                          remote.id === meta.id && remote.ready && remote.hash === a?.hash,
                      );
                  const status = a?.readError
                    ? 'Saved file could not be read'
                    : !a?.blob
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
                      {account && cloudAvailable && a && (
                        <Toggle
                          label="Allow cloud sync"
                          checked={a.syncEnabled !== false}
                          onChange={(value) =>
                            void run(async () => {
                              await storage.saveAsset({ ...a, syncEnabled: value });
                              if (value) await storage.queueProject(p.id);
                              setAssetTick((n) => n + 1);
                            })
                          }
                        />
                      )}
                      {!a?.blob && (
                        <p className="fine-print">
                          {a?.readError ||
                            'This file may only exist on another device. Re-upload the original to restore its references.'}
                        </p>
                      )}
                      <div className="actions">
                        {account &&
                          cloudAvailable &&
                          a?.blob &&
                          a.syncEnabled !== false &&
                          p.cloud &&
                          !remote && (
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
                              if (f)
                                void run(async () => {
                                  await upload(f, meta.id);
                                });
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {account && cloudAvailable && remote && (
                          <button
                            className="tiny-button"
                            onClick={() =>
                              void run(async () => {
                                if (
                                  confirm(
                                    'Remove only this cloud copy? The local file is kept, and shared cloud projects are protected.',
                                  )
                                ) {
                                  await api(
                                    `/assets/${meta.id}?projectId=${p.id}`,
                                    {
                                      method: 'DELETE',
                                      headers: { 'x-workspace-generation': account.generation },
                                    },
                                    account,
                                  );
                                  if (a)
                                    await storage.saveAsset({
                                      ...a,
                                      syncEnabled: false,
                                      status: 'local',
                                    });
                                  await refreshAccount();
                                  setAssetTick((n) => n + 1);
                                }
                              })
                            }
                          >
                            Remove cloud copy
                          </button>
                        )}
                        <button
                          className="tiny-button danger-text"
                          disabled={working}
                          aria-label={`Permanently delete ${meta.name}`}
                          onClick={() => void run(() => permanentDelete(meta.id))}
                        >
                          <Trash2 size={13} /> Delete from project
                        </button>
                      </div>
                    </div>
                  );
                })}
            </>
          ) : (
            <Suspense fallback={<p className="panel-help">Loading source editor…</p>}>
              <SourceEditor
                projectId={p.id}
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
        <PreviewWorkspace
          compact={compact}
          hidden={compact && !fullscreen && mobileTab !== 'preview'}
          project={p}
          pageId={activePageId}
          onPage={(id) => {
            setPageId(id);
            setSelected('');
          }}
          urls={urls}
          frameRef={iframe}
          onSelect={selectPreview}
          selected={selected === 'profile' ? 'profile' : selected}
          fullscreen={fullscreen}
          onFullscreen={() => setFullscreen(!fullscreen)}
        />
        {!!unreadableMedia.length && (
          <div className="media-read-status" role="status">
            Reading local media; retrying automatically: {unreadableMedia.join(', ')}.
          </div>
        )}
        {runtimeError && (
          <div className="preview-error" role="status">
            Preview script: {runtimeError}
            <button aria-label="Dismiss preview error" onClick={() => setRuntimeError('')}>
              <X size={13} />
            </button>
          </div>
        )}
        <aside
          className="studio-right"
          hidden={fullscreen || leftControls || (compact && mobileTab !== 'controls')}
        >
          <button className="category-back" onClick={() => setMobileTab('categories')}>
            ← All categories
          </button>
          <div className="context-heading">
            <button className="tiny-button" onClick={() => chooseCategory('sections')}>
              ← Sections
            </button>
            <h2>{categories.find(([id]) => id === category)?.[1] || 'Properties'}</h2>
          </div>
          <div className="properties" data-category={category}>
            {category === 'settings' ? (
              <>
                <h3>Website settings</h3>
                <p className="panel-help">
                  Choose how visitors enter your website. Save and storage information is available
                  below.
                </p>{' '}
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
                <SaveStatus id={p.id} account={account} />
              </>
            ) : category === 'sections' ? (
              <div className="panel-help">
                <h3>Website components</h3>
                <p>
                  Select a component to edit it, or add, reorder, duplicate and hide components in
                  the list.
                </p>
              </div>
            ) : category === 'metadata' ? (
              <MetadataControls
                project={p}
                urls={urls}
                select={assetSelect}
                onChange={(recipe) =>
                  edit((project) => {
                    project.config.metadata ||= {};
                    recipe(project.config.metadata);
                  })
                }
              />
            ) : category === 'assets' ? (
              <div className="empty-state">
                <h3>Project files</h3>
                <p>
                  {p.assets.length} files in this project. Use the library to search, replace, or
                  permanently delete a file.
                </p>
                <p>Upload from Profile or Background to apply a new file immediately.</p>
                <button className="button outline" onClick={() => chooseCategory('profile')}>
                  Open Profile
                </button>
              </div>
            ) : category === 'code' ? (
              <div className="empty-state">
                <h3>Beyond the visual editor</h3>
                <p>
                  Code is saved with this project and included in exports. Editing custom code
                  refreshes its isolated preview; visual changes update in place.
                </p>
                <button className="button outline" onClick={() => chooseCategory('overview')}>
                  Back to visual editing
                </button>
              </div>
            ) : rightTab === 'content' ? (
              selected === 'profile' ? (
                <>
                  <div className="panel-heading">
                    <h2>A proper introduction.</h2>
                    <span>PROFILE</span>
                  </div>
                  {assetSelect(
                    'Profile picture',
                    p.config.profile.avatar,
                    (v) =>
                      change('profile', (x) => {
                        x.avatar = v;
                      }),
                    'image/',
                  )}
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
                  <details>
                    <summary>Additional profile information</summary>{' '}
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
                  </details>
                  <details>
                    <summary>Picture, banner & crop options</summary>{' '}
                    {assetSelect(
                      'Profile banner',
                      p.config.profile.banner,
                      (v) =>
                        change('profile', (x) => {
                          x.banner = v;
                        }),
                      'image/',
                    )}
                    <details>
                      <summary>Avatar crop & position</summary>
                      <Select
                        label="Avatar alignment"
                        value={p.config.profile.avatarAlign || 'center'}
                        options={['left', 'center', 'right']}
                        onChange={(value) =>
                          change('profile', (v) => {
                            v.avatarAlign = value;
                          })
                        }
                      />
                      <ControlRange
                        label="Crop horizontal position"
                        value={p.config.profile.avatarX ?? 50}
                        min={0}
                        max={100}
                        onChange={(value) =>
                          change('profile', (v) => {
                            v.avatarX = value;
                          })
                        }
                      />
                      <ControlRange
                        label="Crop vertical position"
                        value={p.config.profile.avatarY ?? 50}
                        min={0}
                        max={100}
                        onChange={(value) =>
                          change('profile', (v) => {
                            v.avatarY = value;
                          })
                        }
                      />
                      <ControlRange
                        label="Crop zoom"
                        value={p.config.profile.avatarZoom ?? 1}
                        min={1}
                        max={3}
                        step={0.05}
                        onChange={(value) =>
                          change('profile', (v) => {
                            v.avatarZoom = value;
                          })
                        }
                      />
                      <button
                        className="tiny-button"
                        onClick={() =>
                          change('profile', (v) => {
                            v.avatarX = 50;
                            v.avatarY = 50;
                            v.avatarZoom = 1;
                          })
                        }
                      >
                        Reset crop
                      </button>
                    </details>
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
                    <Range
                      label="Avatar glow"
                      value={p.config.profile.avatarGlow ?? 0}
                      min={0}
                      max={60}
                      onChange={(v) => change('profile', (p) => (p.avatarGlow = v))}
                    />
                    <Range
                      label="Avatar border width"
                      value={p.config.profile.avatarBorderWidth ?? 0}
                      min={0}
                      max={12}
                      onChange={(v) => change('profile', (p) => (p.avatarBorderWidth = v))}
                    />
                    <Color
                      label="Avatar border color"
                      value={p.config.profile.avatarBorderColor || p.config.typography.accent}
                      onChange={(v) => change('profile', (p) => (p.avatarBorderColor = v))}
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
                  </details>
                </>
              ) : section ? (
                <>
                  <div className="panel-heading">
                    <h2>Edit {section.type}</h2>
                    <span>SECTION</span>
                  </div>
                  <div className="section-tools">
                    <button
                      className="tiny-button"
                      onClick={() => {
                        if (confirm('Reset this section? Undo is available.'))
                          sectionEdit((s) => {
                            s.title = `New ${s.type}`;
                            s.body = '';
                            s.url = '';
                            s.items = [];
                            s.assetId = undefined;
                            s.style = undefined;
                          });
                      }}
                    >
                      Reset section
                    </button>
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
                          project.config.sections.push({
                            ...structuredClone(section),
                            id: newId(),
                          });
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
                  {section.type === 'button' && (
                    <ButtonDesigner
                      inherited={siteButtonDefaults(p.config)}
                      value={section.style}
                      onChange={(style) =>
                        sectionEdit((s) => {
                          s.style = style;
                        })
                      }
                    />
                  )}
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
                      label={
                        section.type === 'embed' ? 'YouTube or Spotify URL' : 'Destination URL'
                      }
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
                        <div
                          className="item-editor"
                          data-item-id={item.id}
                          key={item.id}
                          draggable
                          onDragStart={(e) => {
                            itemDrag.current = item.id;
                            e.dataTransfer.setData('application/x-site-item', item.id);
                          }}
                          onDragOver={(e) => {
                            if (e.dataTransfer.types.includes('application/x-site-item'))
                              e.preventDefault();
                          }}
                          onDrop={(e) => {
                            if (!e.dataTransfer.types.includes('application/x-site-item')) return;
                            e.preventDefault();
                            sectionEdit((s) => {
                              const from = s.items.findIndex(
                                (item) => item.id === itemDrag.current,
                              );
                              if (from < 0) return;
                              const [moved] = s.items.splice(from, 1);
                              s.items.splice(i, 0, moved);
                            });
                          }}
                        >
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
                            <SocialPresets
                              onSelect={(label, url) =>
                                sectionEdit((s) => {
                                  s.items[i].label = label;
                                  s.items[i].url = url;
                                })
                              }
                            />
                          )}
                          <button
                            className="tiny-button"
                            aria-label={`Duplicate item ${i + 1}`}
                            onClick={() =>
                              sectionEdit((s) => {
                                s.items.splice(i + 1, 0, {
                                  ...structuredClone(s.items[i]),
                                  id: newId(),
                                });
                              })
                            }
                          >
                            <Copy size={12} /> Duplicate item
                          </button>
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
                          {section.type === 'links' && (
                            <ButtonDesigner
                              inherited={siteButtonDefaults(p.config)}
                              value={item.style}
                              onChange={(style) =>
                                sectionEdit((s) => {
                                  s.items[i].style = style;
                                })
                              }
                            />
                          )}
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
                        disabled={section.items.length >= 5000}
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
                <div className="empty-state">
                  <p>Select a section or add one to begin.</p>
                  <button
                    className="button dark"
                    onClick={() => addSection(category === 'social' ? 'links' : 'button')}
                  >
                    {category === 'social' ? 'Add Social Link' : 'Add Button'}
                  </button>
                </div>
              )
            ) : rightTab === 'design' ? (
              <>
                <details open data-group="background">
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
                  <Select
                    label="Background sizing"
                    options={['cover', 'contain', 'stretch']}
                    value={p.config.background.fit || 'cover'}
                    onChange={(v) =>
                      change('background', (x) => {
                        x.fit = v;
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
                  <details>
                    <summary>Background effects</summary>{' '}
                    <Select
                      label="Background behavior"
                      options={['fixed', 'scroll']}
                      value={p.config.background.attachment || 'fixed'}
                      onChange={(v) =>
                        change('background', (x) => {
                          x.attachment = v;
                        })
                      }
                    />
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
                  </details>
                </details>
                {category === 'background' && (
                  <details>
                    <summary>Advanced background placement & gradient</summary>
                    <GradientControls
                      value={p.config.background}
                      onChange={(value) => change('background', (v) => Object.assign(v, value))}
                    />
                    <ControlRange
                      label="Image horizontal position"
                      value={p.config.background.x ?? 50}
                      min={0}
                      max={100}
                      onChange={(value) =>
                        change('background', (v) => {
                          v.x = value;
                        })
                      }
                    />
                    <ControlRange
                      label="Image vertical position"
                      value={p.config.background.y ?? 50}
                      min={0}
                      max={100}
                      onChange={(value) =>
                        change('background', (v) => {
                          v.y = value;
                        })
                      }
                    />
                  </details>
                )}
                <details data-group="layout">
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
                  {layoutKeys
                    .filter((key) => !['borderWidth', 'shadow', 'glass', 'glow'].includes(key))
                    .map(layoutControl)}
                  <details>
                    <summary>Advanced card appearance</summary>
                    {layoutKeys
                      .filter((key) => ['borderWidth', 'shadow', 'glass', 'glow'].includes(key))
                      .map(layoutControl)}
                  </details>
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
                {category === 'layout' && (
                  <>
                    <ControlRange
                      label="Card height (0 = auto)"
                      value={p.config.layout.height || 0}
                      min={0}
                      max={2400}
                      onChange={(height) =>
                        change('layout', (v) => {
                          v.height = height;
                        })
                      }
                    />
                    <ControlRange
                      label="Page spacing"
                      value={p.config.layout.margin ?? 36}
                      min={0}
                      max={200}
                      onChange={(margin) =>
                        change('layout', (v) => {
                          v.margin = margin;
                        })
                      }
                    />
                    <Select
                      label="Content layout"
                      value={p.config.layout.columns || 'single'}
                      options={['single', 'portfolio']}
                      onChange={(columns) =>
                        change('layout', (v) => {
                          v.columns = columns;
                        })
                      }
                    />
                  </>
                )}
                <details data-group="typography">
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
                {category === 'typography' && (
                  <TypographyControls
                    value={p.config.typography}
                    onChange={(value) => change('typography', (v) => Object.assign(v, value))}
                  />
                )}
                <details data-group="footer">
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
              </>
            ) : (
              <>
                <div className="panel-heading">
                  <h2>A little life.</h2>
                  <span>ANIMATION</span>
                </div>
                <p className="panel-help">Motion always respects reduced-motion preferences.</p>
                <EffectsControls
                  mode={category === 'effects' ? 'effects' : 'animations'}
                  config={p.config}
                  onAnimation={(value) => change('animation', (v) => Object.assign(v, value))}
                  onEffects={(effects) =>
                    edit((p) => {
                      p.config.effects = effects;
                    })
                  }
                />
                <div className="animation-basic">
                  <Select
                    label="Entrance animation"
                    value={p.config.animation.type}
                    options={animationKinds}
                    onChange={(v) =>
                      change('animation', (x) => {
                        x.type = v;
                      })
                    }
                  />
                  <details>
                    <summary>Animation timing & intensity</summary>{' '}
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
                  </details>
                  {(['stagger', 'hover', 'text', 'gradient', 'border'] as const).map((key) => (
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
                  ))}
                  <button
                    className="button outline small"
                    onClick={() => {
                      const frame = iframe.current;
                      if (frame)
                        frame.contentWindow?.postMessage(
                          { type: 'replay', channel: frame.dataset.channel },
                          '*',
                        );
                      setRuntimeError('');
                    }}
                  >
                    Replay preview <ArrowUpRight size={14} />
                  </button>
                </div>
              </>
            )}
            {account && cloudAvailable && p.cloud && (
              <div className="editor-cloud">
                <Cloud size={16} />
                <p>
                  Automatic cloud saving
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
                          'Open the latest cloud version? Unsent local edits will be preserved.',
                        )
                      ) {
                        await storage.saveProject(latest.current);
                        const incoming = await pullProject(p.id, await api<Account>('/me'));
                        latest.current = incoming;
                        setHistory({ past: [], present: incoming, future: [] });
                        setAssetTick((n) => n + 1);
                        notify(
                          'Cloud project opened. Any divergent local work was preserved for review.',
                        );
                      }
                    })
                  }
                >
                  Review cloud version <Cloud size={13} />
                </button>
              </div>
            )}
          </div>
        </aside>
        <div
          className="mobile-studio-tabs"
          role="group"
          aria-label="Editor view"
          hidden={!compact || fullscreen}
        >
          <button
            className={mobileTab === 'preview' ? 'active' : ''}
            aria-pressed={mobileTab === 'preview'}
            onClick={() => setMobileTab('preview')}
          >
            <Eye size={17} />
            Preview
          </button>
          <button
            className={mobileTab === 'categories' ? 'active' : ''}
            aria-pressed={mobileTab === 'categories'}
            onClick={() => setMobileTab('categories')}
          >
            <List size={17} />
            Categories
          </button>
          <button
            className={mobileTab === 'controls' ? 'active' : ''}
            aria-pressed={mobileTab === 'controls'}
            onClick={() => setMobileTab('controls')}
          >
            <Palette size={17} />
            Edit {categories.find(([id]) => id === category)?.[1] || 'website'}
          </button>
        </div>
      </main>
    </PaletteContext.Provider>
  );
}
function Chevron() {
  return <ArrowUpRight size={13} />;
}
function Shield() {
  return <Check size={12} />;
}
