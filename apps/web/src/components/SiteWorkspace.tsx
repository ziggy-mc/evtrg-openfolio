import { useState, type ReactNode } from 'react';
import { Plus, MoreHorizontal } from 'lucide-react';
import {
  type LocalProject,
  type Section,
  type SitePage,
  newId,
} from '../../../../packages/shared/src/schema';
import {
  componentDefinition,
  componentsFor,
  createComponent,
  type ComponentKind,
} from '../../../../packages/shared/src/components';
import {
  projectType,
  uniqueSlug,
  duplicatePage,
  removePageReferences,
} from '../../../../packages/shared/src/projects';
import { ActionMenu } from './ActionMenu';
import { NumericInput } from './NumericInput';
import { ButtonDesigner } from './ButtonDesigner';
import { siteButtonDefaults } from '../../../../packages/shared/src/customization';
export type SiteMode = 'components' | 'pages' | 'navigation' | 'siteFooter';
type Props = {
  project: LocalProject;
  pageId?: string;
  onPage: (id: string) => void;
  mode: SiteMode;
  selected: string;
  select: (id: string) => void;
  edit: (fn: (p: LocalProject) => void) => void;
  assetSelect: (
    label: string,
    value: string | undefined,
    set: (id: string | undefined) => void,
    accept?: string,
  ) => ReactNode;
  category: (name: string) => void;
};
const Field = ({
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
}) => (
  <label className="site-control">
    <span>{label}</span>
    {multiline ? (
      <textarea value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} />
    ) : (
      <input value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} />
    )}
  </label>
);
function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (s: string) => void;
}) {
  return (
    <label className="site-control">
      <span>{label}</span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}
const item = (): Section['items'][number] => ({
  id: newId(),
  label: '',
  url: '',
  description: '',
  icon: '↗',
});
export function SiteWorkspace({
  project: p,
  pageId,
  onPage,
  mode,
  selected,
  select,
  edit,
  assetSelect,
  category,
}: Props) {
  const pages = p.config.pages || [];
  const page = pages.find((p) => p.id === pageId) || pages.find((p) => p.slug === 'index');
  const sections = page?.sections || p.config.sections;
  const totalComponents =
    p.config.sections.length + pages.reduce((n, p) => n + p.sections.length, 0);
  const current = sections.find((s) => s.id === selected);
  const [pageName, setPageName] = useState('');
  const [library, setLibrary] = useState(false),
    [search, setSearch] = useState(''),
    [group, setGroup] = useState(projectType(p) === 'showcase' ? 'Showcase' : 'Content');
  const changeSections = (fn: (s: Section[]) => void) =>
    edit((p) => fn(p.config.pages?.find((p) => p.id === page?.id)?.sections || p.config.sections));
  const changeSection = (fn: (s: Section) => void) =>
    changeSections((sections) => {
      const s = sections.find((s) => s.id === selected);
      if (s) fn(s);
    });
  const changePage = (fn: (p: SitePage) => void) =>
    edit((p) => {
      const found = p.config.pages?.find((x) => x.id === page?.id);
      if (found) fn(found);
    });
  const reorder = <T,>(items: T[], index: number, delta: number) => {
    const other = index + delta;
    if (other >= 0 && other < items.length)
      [items[index], items[other]] = [items[other], items[index]];
  };
  const add = (type: ComponentKind) => {
    if (type === 'navigation' || type === 'siteFooter') {
      category(type === 'siteFooter' ? 'footer' : type);
      setLibrary(false);
      return;
    }
    const s = createComponent(type);
    changeSections((items) => items.push(s));
    select(s.id);
    setLibrary(false);
  };
  const updateItem = (index: number, fn: (i: Section['items'][number]) => void) =>
    changeSection((s) => fn(s.items[index]));
  const pageSelect = (
    label: string,
    value: string | undefined,
    set: (id: string | undefined) => void,
  ) => (
    <label className="site-control">
      <span>{label}</span>
      <select
        aria-label={label}
        value={value || ''}
        onChange={(e) => set(e.target.value || undefined)}
      >
        <option value="">Use destination URL</option>
        {pages.map((page) => (
          <option value={page.id} key={page.id}>
            {page.name}
          </option>
        ))}
      </select>
    </label>
  );
  const linksEditor = (
    links: Section['items'],
    set: (links: Section['items']) => void,
    label: string,
    limit = 100,
  ) => (
    <div className="links-editor">
      <h3>{label}</h3>
      {links.map((i, index) => (
        <details key={i.id}>
          <summary>{i.label || `Link ${index + 1}`}</summary>
          <Field
            label={`Link ${index + 1} label`}
            value={i.label}
            max={160}
            onChange={(v) => set(links.map((l) => (l.id === i.id ? { ...l, label: v } : l)))}
          />
          {pageSelect(`Link ${index + 1} page`, i.pageId, (v) =>
            set(links.map((l) => (l.id === i.id ? { ...l, pageId: v } : l))),
          )}
          {i.pageId && (
            <label className="site-control">
              <span>Link {index + 1} section</span>
              <select
                aria-label={`Link ${index + 1} section`}
                value={i.sectionId || ''}
                onChange={(e) =>
                  set(
                    links.map((l) =>
                      l.id === i.id ? { ...l, sectionId: e.target.value || undefined } : l,
                    ),
                  )
                }
              >
                <option value="">Top of page</option>
                {pages
                  .find((p) => p.id === i.pageId)
                  ?.sections.map((s, index) => (
                    <option value={s.id} key={s.id}>
                      {s.title || s.type} ({index + 1})
                    </option>
                  ))}
              </select>
            </label>
          )}
          {!i.pageId && (
            <Field
              label={`Link ${index + 1} URL`}
              value={i.url}
              max={2048}
              onChange={(v) => set(links.map((l) => (l.id === i.id ? { ...l, url: v } : l)))}
            />
          )}
          <div className="actions">
            <button
              onClick={() => {
                const copy = [...links];
                reorder(copy, index, -1);
                set(copy);
              }}
              disabled={index === 0}
            >
              Move link up
            </button>
            <button
              onClick={() => {
                const copy = [...links];
                reorder(copy, index, 1);
                set(copy);
              }}
              disabled={index === links.length - 1}
            >
              Move link down
            </button>
            <button className="danger-text" onClick={() => set(links.filter((l) => l.id !== i.id))}>
              Remove link
            </button>
          </div>
        </details>
      ))}
      <button
        className="button outline small"
        disabled={links.length >= limit}
        onClick={() => set([...links, item()])}
      >
        Add link
      </button>
    </div>
  );
  if (mode === 'pages')
    return (
      <div className="site-workspace">
        <h2>Website pages</h2>
        <p>Each page exports as its own HTML file. Navigation and footer settings are shared.</p>
        <div className="page-list">
          {pages.map((pg, index) => (
            <div className={pg.id === page?.id ? 'selected' : ''} key={pg.id}>
              <button
                onClick={() => {
                  onPage(pg.id);
                  select('');
                }}
              >
                <strong>{pg.name}</strong>
                <small>{pg.slug}.html</small>
              </button>
              <ActionMenu
                label={`Page actions for ${pg.name}`}
                trigger={<MoreHorizontal size={18} />}
              >
                <button
                  role="menuitem"
                  onClick={() => edit((p) => reorder(p.config.pages!, index, -1))}
                  disabled={index === 0}
                >
                  Move up
                </button>
                <button
                  role="menuitem"
                  onClick={() => edit((p) => reorder(p.config.pages!, index, 1))}
                  disabled={index === pages.length - 1}
                >
                  Move down
                </button>
                <button
                  role="menuitem"
                  disabled={pages.length >= 30 || totalComponents + pg.sections.length > 2000}
                  onClick={() => {
                    const copy = duplicatePage(pg, pages);
                    edit((p) => p.config.pages!.push(copy));
                    onPage(copy.id);
                  }}
                >
                  Duplicate page
                </button>
                <button
                  role="menuitem"
                  className="danger-text"
                  disabled={pages.length === 1}
                  onClick={() => {
                    if (
                      confirm(
                        `Delete ${pg.name} and its components? Uploaded assets are kept. ${pg.slug === 'index' ? 'The next page becomes Home (index.html).' : ''}`,
                      )
                    ) {
                      const remaining = pages.filter((p) => p.id !== pg.id);
                      edit((p) => {
                        p.config.pages = p.config.pages!.filter((p) => p.id !== pg.id);
                        if (pg.slug === 'index') p.config.pages[0].slug = 'index';
                        removePageReferences(p, pg.id);
                      });
                      onPage(remaining[0].id);
                      select('');
                    }
                  }}
                >
                  Delete page
                </button>
              </ActionMenu>
            </div>
          ))}
        </div>
        <Field label="New page name" value={pageName} max={100} onChange={setPageName} />
        <button
          className="button outline"
          disabled={pages.length >= 30 || !pageName.trim()}
          onClick={() => {
            const pg: SitePage = {
              id: newId(),
              name: pageName.trim(),
              slug: uniqueSlug(pageName, pages),
              sections: [],
            };
            edit((p) => p.config.pages!.push(pg));
            onPage(pg.id);
            setPageName('');
            select('');
          }}
        >
          <Plus size={16} /> Add page
        </button>
        {page && (
          <>
            <hr />
            <Field
              label="Page name"
              value={page.name}
              max={100}
              onChange={(v) => {
                if (v.trim()) changePage((p) => (p.name = v));
              }}
            />
            <p className="fine-print">Filename: {page.slug}.html</p>
            <details>
              <summary>Page metadata</summary>
              <Field
                label="Page title"
                value={page.metadata?.title || ''}
                max={200}
                onChange={(v) => changePage((p) => (p.metadata = { ...p.metadata, title: v }))}
              />
              <Field
                label="Page description"
                value={page.metadata?.description || ''}
                multiline
                max={1000}
                onChange={(v) =>
                  changePage((p) => (p.metadata = { ...p.metadata, description: v }))
                }
              />
              {assetSelect(
                'Page social preview image',
                page.metadata?.image,
                (id) => changePage((p) => (p.metadata = { ...p.metadata, image: id })),
                'image/',
              )}
              <Field
                label="Page public URL"
                value={page.metadata?.publicUrl || ''}
                max={2000}
                onChange={(v) => changePage((p) => (p.metadata = { ...p.metadata, publicUrl: v }))}
              />
            </details>
            <button className="button outline" onClick={() => category('components')}>
              Edit page components
            </button>
          </>
        )}
      </div>
    );
  if (mode === 'navigation') {
    const n = p.config.navigation;
    return (
      <div className="site-workspace">
        <h2>Shared navigation</h2>
        <p>Links appear on every page. Page links follow the generated HTML filenames.</p>
        {!n ? (
          <button
            className="button dark"
            onClick={() =>
              edit(
                (p) =>
                  (p.config.navigation = {
                    name: p.title,
                    sticky: false,
                    background: p.config.background.color,
                    opacity: 1,
                    links: pages.map((pg) => ({ ...item(), label: pg.name, pageId: pg.id })),
                  }),
              )
            }
          >
            Add website navigation
          </button>
        ) : (
          <>
            <Field
              label="Website name"
              value={n.name}
              max={160}
              onChange={(v) => edit((p) => (p.config.navigation!.name = v))}
            />
            {assetSelect(
              'Website logo',
              n.logo,
              (v) => edit((p) => (p.config.navigation!.logo = v)),
              'image/',
            )}
            <label className="site-control">
              <span>Navigation background</span>
              <input
                type="color"
                value={n.background}
                onChange={(e) => edit((p) => (p.config.navigation!.background = e.target.value))}
              />
            </label>
            <label className="site-control">
              <span>Navigation opacity</span>
              <NumericInput
                label="Navigation opacity"
                value={n.opacity}
                min={0}
                max={1}
                step={0.05}
                onCommit={(v) => edit((p) => (p.config.navigation!.opacity = v))}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={n.sticky}
                onChange={(e) => edit((p) => (p.config.navigation!.sticky = e.target.checked))}
              />{' '}
              Sticky navigation
            </label>
            {linksEditor(
              n.links,
              (links) => edit((p) => (p.config.navigation!.links = links)),
              'Navigation links',
            )}
            <button className="danger-text" onClick={() => edit((p) => delete p.config.navigation)}>
              Remove navigation
            </button>
          </>
        )}
      </div>
    );
  }
  if (mode === 'siteFooter') {
    const f = p.config.siteFooter;
    return (
      <div className="site-workspace">
        <h2>Shared footer</h2>
        <p>Optional attribution is fully editable. Changes apply to every page.</p>
        <label>
          <input
            type="checkbox"
            checked={p.config.footer.visible}
            onChange={(e) => edit((p) => (p.config.footer.visible = e.target.checked))}
          />{' '}
          Show footer
        </label>
        <Field
          label="Footer attribution"
          value={p.config.footer.text}
          max={240}
          onChange={(v) => edit((p) => (p.config.footer.text = v))}
        />
        <Field
          label="Footer attribution link"
          value={p.config.footer.url}
          max={2048}
          onChange={(v) => edit((p) => (p.config.footer.url = v))}
        />
        <label className="site-control">
          <span>Footer color</span>
          <input
            type="color"
            value={p.config.footer.color}
            onChange={(e) => edit((p) => (p.config.footer.color = e.target.value))}
          />
        </label>
        <label className="site-control">
          <span>Footer font size</span>
          <NumericInput
            label="Footer font size"
            min={10}
            max={30}
            value={p.config.footer.size}
            onCommit={(v) => edit((p) => (p.config.footer.size = v))}
          />
        </label>
        {!f ? (
          <button
            className="button outline"
            onClick={() =>
              edit((p) => {
                p.config.footer.visible = true;
                p.config.siteFooter = {
                  name: p.title,
                  copyright: '',
                  contact: '',
                  columns: [],
                  social: [],
                };
              })
            }
          >
            Add footer columns
          </button>
        ) : (
          <>
            <Field
              label="Footer website name"
              value={f.name}
              max={160}
              onChange={(v) => edit((p) => (p.config.siteFooter!.name = v))}
            />
            <Field
              label="Copyright"
              value={f.copyright}
              max={240}
              onChange={(v) => edit((p) => (p.config.siteFooter!.copyright = v))}
            />
            <Field
              label="Footer contact information"
              value={f.contact}
              max={1000}
              multiline
              onChange={(v) => edit((p) => (p.config.siteFooter!.contact = v))}
            />
            {f.columns.map((column, index) => (
              <details key={index}>
                <summary>{column.title || `Column ${index + 1}`}</summary>
                <Field
                  label={`Column ${index + 1} title`}
                  value={column.title}
                  max={100}
                  onChange={(v) => edit((p) => (p.config.siteFooter!.columns[index].title = v))}
                />
                {linksEditor(
                  column.links,
                  (links) => edit((p) => (p.config.siteFooter!.columns[index].links = links)),
                  'Column links',
                )}
                <button
                  className="danger-text"
                  onClick={() => edit((p) => p.config.siteFooter!.columns.splice(index, 1))}
                >
                  Remove column
                </button>
              </details>
            ))}
            <button
              className="button outline small"
              disabled={f.columns.length >= 6}
              onClick={() =>
                edit((p) => p.config.siteFooter!.columns.push({ title: 'Links', links: [] }))
              }
            >
              Add footer column
            </button>
            {linksEditor(
              f.social,
              (links) => edit((p) => (p.config.siteFooter!.social = links)),
              'Footer social links',
              30,
            )}
          </>
        )}
      </div>
    );
  }
  const definition = current && componentDefinition(current.type);
  const defs = componentsFor(projectType(p)).filter(
    (d) => !(d.type === 'profile' && !p.config.pages),
  );
  return (
    <div className="site-workspace">
      <div className="row">
        <h2>{page?.name || 'Your canvas'}</h2>
        <small>{sections.length} components</small>
      </div>
      <button
        className="button dark"
        disabled={totalComponents >= 2000}
        onClick={() => {
          setLibrary(!library);
          select('');
        }}
      >
        <Plus size={16} /> Add component
      </button>
      {library && (
        <div className="component-library">
          <Field label="Search components" value={search} max={100} onChange={setSearch} />
          <Choice
            label="Component category"
            value={group}
            options={[...new Set(defs.map((d) => d.group))]}
            onChange={setGroup}
          />
          <div className="component-options">
            {defs
              .filter((d) =>
                search
                  ? `${d.name} ${d.description} ${d.group}`
                      .toLowerCase()
                      .includes(search.toLowerCase())
                  : d.group === group,
              )
              .map((d) => (
                <button key={d.type} onClick={() => add(d.type)}>
                  <strong>{d.name}</strong>
                  <span>{d.description}</span>
                </button>
              ))}
          </div>
        </div>
      )}
      {!sections.length && !library && (
        <p className="empty-state">Your page is blank. Add a component to begin.</p>
      )}
      <div className="site-component-list">
        {sections.map((s, index) => (
          <div className={selected === s.id ? 'selected' : ''} key={s.id}>
            <button
              onClick={() => {
                select(s.id);
                setLibrary(false);
              }}
            >
              <strong>{s.title || componentDefinition(s.type).name}</strong>
              <small>
                {componentDefinition(s.type).name}
                {s.visible ? '' : ' · hidden'}
              </small>
            </button>
            <ActionMenu
              label={`Component actions for ${s.title || s.type}`}
              trigger={<MoreHorizontal size={18} />}
            >
              <button
                role="menuitem"
                disabled={index === 0}
                onClick={() => changeSections((items) => reorder(items, index, -1))}
              >
                Move up
              </button>
              <button
                role="menuitem"
                disabled={index === sections.length - 1}
                onClick={() => changeSections((items) => reorder(items, index, 1))}
              >
                Move down
              </button>
              <button
                role="menuitem"
                disabled={totalComponents >= 2000}
                onClick={() => {
                  const copy = structuredClone(s);
                  copy.id = newId();
                  copy.items.forEach((i) => (i.id = newId()));
                  changeSections((items) => items.splice(index + 1, 0, copy));
                  select(copy.id);
                }}
              >
                Duplicate component
              </button>
              <button
                role="menuitem"
                onClick={() => changeSections((items) => (items[index].visible = !s.visible))}
              >
                {s.visible ? 'Hide component' : 'Show component'}
              </button>
              <button
                role="menuitem"
                className="danger-text"
                onClick={() => {
                  if (
                    confirm('Delete this component? Uploaded files are kept. Undo is available.')
                  ) {
                    changeSections((items) => items.splice(index, 1));
                    select('');
                  }
                }}
              >
                Delete component
              </button>
            </ActionMenu>
          </div>
        ))}
      </div>
      {current && definition && (
        <div className="component-inspector">
          <h3>Edit {definition.name}</h3>
          {current.type === 'profile' ? (
            <button className="button outline" onClick={() => category('profile')}>
              Customize personal profile
            </button>
          ) : (
            <>
              {definition.properties.includes('title') && (
                <Field
                  label="Component heading"
                  value={current.title}
                  max={160}
                  onChange={(v) => changeSection((s) => (s.title = v))}
                />
              )}
              {definition.properties.includes('body') && (
                <Field
                  label="Component description"
                  value={current.body}
                  multiline
                  onChange={(v) => changeSection((s) => (s.body = v))}
                />
              )}
              {definition.properties.includes('url') && (
                <Field
                  label="Component destination URL"
                  value={current.url}
                  max={2048}
                  onChange={(v) => changeSection((s) => (s.url = v))}
                />
              )}
              {definition.properties.includes('assetId') &&
                assetSelect(
                  'Component image or media',
                  current.assetId,
                  (v) => changeSection((s) => (s.assetId = v)),
                  current.type === 'audio' ? 'audio/' : 'image/',
                )}
              {definition.properties.includes('backgroundAsset') &&
                assetSelect(
                  'Hero background image',
                  current.options?.backgroundAsset,
                  (v) => changeSection((s) => (s.options = { ...s.options, backgroundAsset: v })),
                  'image/',
                )}
              {definition.properties.includes('layout') && (
                <Choice
                  label="Component layout"
                  value={current.options?.layout || 'centered'}
                  options={['centered', 'split', 'image-left']}
                  onChange={(v) =>
                    changeSection((s) => (s.options = { ...s.options, layout: v as 'split' }))
                  }
                />
              )}
              {definition.properties.includes('align') && (
                <Choice
                  label="Component alignment"
                  value={current.options?.align || 'left'}
                  options={['left', 'center', 'right']}
                  onChange={(v) =>
                    changeSection((s) => (s.options = { ...s.options, align: v as 'left' }))
                  }
                />
              )}
              {definition.properties.includes('columns') && (
                <label className="site-control">
                  <span>Columns</span>
                  <NumericInput
                    label="Component columns"
                    min={1}
                    max={6}
                    value={current.options?.columns || 3}
                    onCommit={(v) =>
                      changeSection((s) => (s.options = { ...s.options, columns: v }))
                    }
                  />
                </label>
              )}
              {definition.properties.includes('aspect') && (
                <Choice
                  label="Image aspect ratio"
                  value={current.options?.aspect || 'landscape'}
                  options={['auto', 'square', 'landscape', 'portrait']}
                  onChange={(v) =>
                    changeSection((s) => (s.options = { ...s.options, aspect: v as 'auto' }))
                  }
                />
              )}
              {definition.properties.includes('enlarge') && (
                <label>
                  <input
                    type="checkbox"
                    checked={current.options?.enlarge || false}
                    onChange={(e) =>
                      changeSection(
                        (s) => (s.options = { ...s.options, enlarge: e.target.checked }),
                      )
                    }
                  />{' '}
                  Allow image enlargement
                </label>
              )}
              {definition.properties.includes('padding') && (
                <label className="site-control">
                  <span>Spacing height</span>
                  <NumericInput
                    label="Spacing height"
                    min={0}
                    max={160}
                    value={current.options?.padding ?? 32}
                    onCommit={(v) =>
                      changeSection((s) => (s.options = { ...s.options, padding: v }))
                    }
                  />
                </label>
              )}
              {current.type === 'audio' && (
                <details>
                  <summary>Music playback</summary>
                  <label>
                    <input
                      type="checkbox"
                      checked={current.options?.loop || false}
                      onChange={(e) =>
                        changeSection((s) => (s.options = { ...s.options, loop: e.target.checked }))
                      }
                    />{' '}
                    Loop music
                  </label>
                  <label className="site-control">
                    <span>Playback volume</span>
                    <NumericInput
                      label="Playback volume"
                      value={current.options?.volume ?? 1}
                      min={0}
                      max={1}
                      step={0.05}
                      onCommit={(v) =>
                        changeSection((s) => (s.options = { ...s.options, volume: v }))
                      }
                    />
                  </label>
                  <p>Visitors start playback using the player. Sound never starts unexpectedly.</p>
                </details>
              )}
              {current.type === 'contact' && (
                <p className="fine-print">
                  Use mailto:, tel:, or a real external contact page. This component does not send
                  messages.
                </p>
              )}
              {current.type === 'testimonials' && (
                <p className="inline-notice">
                  Publish only real quotes you have permission to share. No endorsements are
                  generated.
                </p>
              )}
              {current.type === 'button' && (
                <details>
                  <summary>Button appearance</summary>
                  <ButtonDesigner
                    inherited={siteButtonDefaults(p.config)}
                    value={current.style}
                    onChange={(v) => changeSection((s) => (s.style = v))}
                  />
                </details>
              )}
              {definition.itemFields && (
                <div className="component-items">
                  <h3>
                    {current.type === 'faq'
                      ? 'Questions'
                      : current.type === 'hero' || current.type === 'cta'
                        ? 'Action buttons'
                        : 'Items'}
                  </h3>
                  {current.items.map((i, index) => (
                    <details key={i.id} open={current.items.length === 1}>
                      <summary>{i.label || `Item ${index + 1}`}</summary>
                      {definition.itemFields!.includes('label') && (
                        <Field
                          label={`Item ${index + 1} title`}
                          value={i.label}
                          max={160}
                          onChange={(v) => updateItem(index, (i) => (i.label = v))}
                        />
                      )}
                      {definition.itemFields!.includes('description') && (
                        <Field
                          label={`Item ${index + 1} description`}
                          value={i.description}
                          multiline
                          max={1000}
                          onChange={(v) => updateItem(index, (i) => (i.description = v))}
                        />
                      )}
                      {definition.itemFields!.includes('role') && (
                        <Field
                          label={`Item ${index + 1} role or dates`}
                          value={i.role || ''}
                          max={160}
                          onChange={(v) => updateItem(index, (i) => (i.role = v))}
                        />
                      )}
                      {definition.itemFields!.includes('tags') && (
                        <Field
                          label={`Item ${index + 1} technology tags`}
                          value={i.tags || ''}
                          max={500}
                          onChange={(v) => updateItem(index, (i) => (i.tags = v))}
                        />
                      )}
                      {definition.itemFields!.includes('pageId') &&
                        pageSelect(`Item ${index + 1} page`, i.pageId, (v) =>
                          updateItem(index, (i) => (i.pageId = v)),
                        )}
                      {definition.itemFields!.includes('url') && !i.pageId && (
                        <Field
                          label={`Item ${index + 1} URL`}
                          value={i.url}
                          max={2048}
                          onChange={(v) => updateItem(index, (i) => (i.url = v))}
                        />
                      )}
                      {definition.itemFields!.includes('icon') && (
                        <Field
                          label={`Item ${index + 1} icon`}
                          value={i.icon}
                          max={20}
                          onChange={(v) => updateItem(index, (i) => (i.icon = v))}
                        />
                      )}
                      {definition.itemFields!.includes('assetId') &&
                        assetSelect(
                          `Item ${index + 1} image`,
                          i.assetId,
                          (v) => updateItem(index, (i) => (i.assetId = v)),
                          'image/',
                        )}
                      {definition.itemFields!.includes('links') && (
                        <div>
                          <h4>
                            {current.type === 'team'
                              ? 'Member social links'
                              : 'Download and documentation links'}
                          </h4>
                          {(i.links || []).map((link, linkIndex) => (
                            <div key={linkIndex}>
                              <Field
                                label={`${current.type === 'team' ? 'Member' : 'Action'} link ${linkIndex + 1} label`}
                                value={link.label}
                                max={160}
                                onChange={(v) =>
                                  updateItem(index, (i) => (i.links![linkIndex].label = v))
                                }
                              />
                              <Field
                                label={`${current.type === 'team' ? 'Member' : 'Action'} link ${linkIndex + 1} URL`}
                                value={link.url}
                                max={2048}
                                onChange={(v) =>
                                  updateItem(index, (i) => (i.links![linkIndex].url = v))
                                }
                              />
                              <button
                                className="danger-text"
                                onClick={() =>
                                  updateItem(index, (i) => i.links!.splice(linkIndex, 1))
                                }
                              >
                                Remove member link
                              </button>
                            </div>
                          ))}
                          <button
                            className="button outline small"
                            disabled={(i.links?.length || 0) >= 12}
                            onClick={() =>
                              updateItem(
                                index,
                                (i) => (i.links = [...(i.links || []), { label: '', url: '' }]),
                              )
                            }
                          >
                            {current.type === 'team'
                              ? 'Add member link'
                              : 'Add download or documentation link'}
                          </button>
                        </div>
                      )}
                      <details>
                        <summary>Item appearance</summary>
                        <ButtonDesigner
                          inherited={{
                            ...siteButtonDefaults(p.config),
                            ...(i.pageId ? { newTab: false } : {}),
                          }}
                          value={i.style}
                          onChange={(v) => updateItem(index, (i) => (i.style = v))}
                        />
                      </details>
                      <div className="actions">
                        <button
                          disabled={index === 0}
                          onClick={() => changeSection((s) => reorder(s.items, index, -1))}
                        >
                          Move item up
                        </button>
                        <button
                          disabled={index === current.items.length - 1}
                          onClick={() => changeSection((s) => reorder(s.items, index, 1))}
                        >
                          Move item down
                        </button>
                        <button
                          onClick={() =>
                            changeSection((s) =>
                              s.items.splice(index + 1, 0, { ...structuredClone(i), id: newId() }),
                            )
                          }
                        >
                          Duplicate item
                        </button>
                        <button
                          className="danger-text"
                          onClick={() => changeSection((s) => s.items.splice(index, 1))}
                        >
                          Remove item
                        </button>
                      </div>
                    </details>
                  ))}
                  <button
                    className="button outline small"
                    disabled={
                      current.items.length >= 100 ||
                      ((current.type === 'hero' || current.type === 'cta') &&
                        current.items.length >= 2)
                    }
                    onClick={() => changeSection((s) => s.items.push(item()))}
                  >
                    Add item
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
