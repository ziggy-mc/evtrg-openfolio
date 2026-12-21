import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  Monitor,
  Smartphone,
  Tablet,
  Laptop,
  Maximize2,
  Minimize2,
  RefreshCw,
  MousePointer2,
  Eye,
  ArrowLeftRight,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { type LocalProject } from '../../../../packages/shared/src/schema';
import { renderProject } from '../../../../packages/shared/src/render';
import { preference, setPreference } from '../storage';
import { NumericInput } from './NumericInput';
const presets = [
  { label: 'Mobile', width: 390, height: 844, Icon: Smartphone },
  { label: 'Tablet', width: 768, height: 1024, Icon: Tablet },
  { label: 'Laptop', width: 1366, height: 768, Icon: Laptop },
  { label: 'Desktop', width: 1920, height: 1080, Icon: Monitor },
  { label: 'Ultrawide', width: 3440, height: 1440, Icon: Monitor },
];
export function PreviewWorkspace({
  project,
  pageId,
  onPage,
  urls,
  frameRef,
  onSelect,
  selected,
  fullscreen,
  onFullscreen,
}: {
  project: LocalProject;
  pageId?: string;
  onPage?: (id: string) => void;
  urls: Record<string, string>;
  frameRef: RefObject<HTMLIFrameElement | null>;
  onSelect: (id: string) => void;
  selected: string;
  fullscreen: boolean;
  onFullscreen: () => void;
}) {
  const channel = useRef(crypto.randomUUID()).current;
  const [viewport, setViewport] = useState({ width: 900, height: 740 }),
    [editing, setEditing] = useState(true),
    [fit, setFit] = useState(true),
    [zoom, setZoom] = useState(1),
    [bounds, setBounds] = useState({ width: 900, height: 740 });
  const container = useRef<HTMLDivElement>(null),
    ready = useRef(false),
    codeKey = useRef(JSON.stringify(project.config.code));
  const nonce = document.querySelector<HTMLMetaElement>('meta[name=preview-nonce]')?.content;
  const render = useMemo(
    () => renderProject(project, urls, true, nonce, { channel, selected, editing }, pageId),
    [project, urls, nonce, channel, selected, editing, pageId],
  );
  const latest = useRef(render);
  latest.current = render;
  const [documentHtml, setDocumentHtml] = useState(render.html);
  useEffect(() => {
    void preference(
      'editor-viewport',
      window.innerWidth < 760 ? { width: 390, height: 844 } : { width: 900, height: 740 },
    ).then(setViewport);
  }, []);
  useEffect(() => {
    void setPreference('editor-viewport', viewport);
  }, [viewport]);
  useEffect(() => {
    const node = container.current;
    if (!node) return;
    const observer = new ResizeObserver((entries) =>
      setBounds({
        width: Math.max(1, entries[0].contentRect.width - 40),
        height: Math.max(1, entries[0].contentRect.height - 40),
      }),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const send = (data: Record<string, unknown>) =>
    frameRef.current?.contentWindow?.postMessage({ ...data, channel }, '*');
  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (
        event.source !== frameRef.current?.contentWindow ||
        event.origin !== 'null' ||
        event.data?.channel !== channel
      )
        return;
      if (event.data.type === 'openfolio-preview-page') {
        const page = project.config.pages?.find(
          (p) => p.id === event.data.pageId || `${p.slug}.html` === event.data.filename,
        );
        if (page) onPage?.(page.id);
      }
      if (event.data.type === 'preview-ready') {
        ready.current = true;
        send({
          type: 'update',
          body: latest.current.body,
          css: latest.current.css,
          head: latest.current.head,
          editing,
          selected,
        });
      }
      if (
        event.data.type === 'preview-select' &&
        typeof event.data.id === 'string' &&
        event.data.id.length < 100
      )
        onSelect(event.data.id);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [channel, onSelect, editing, selected, onPage, project.config.pages]);
  useEffect(() => {
    const source = JSON.stringify(project.config.code);
    if (source !== codeKey.current) {
      const timer = setTimeout(() => {
        codeKey.current = source;
        ready.current = false;
        setDocumentHtml(latest.current.html);
      }, 300);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => {
      if (ready.current)
        send({
          type: 'update',
          body: render.body,
          css: render.css,
          head: render.head,
          selected,
          editing,
        });
    }, 50);
    return () => clearTimeout(timer);
  }, [render, selected, editing, project.config.code]);
  const scale = fit
    ? Math.max(0.02, Math.min(1, bounds.width / viewport.width, bounds.height / viewport.height))
    : zoom;
  return (
    <section className="preview-area">
      <div className="preview-toolbar">
        {project.config.pages && (
          <label className="preview-page-select">
            Preview page
            <select
              aria-label="Preview page"
              value={pageId || project.config.pages.find((p) => p.slug === 'index')?.id}
              onChange={(e) => onPage?.(e.target.value)}
            >
              {project.config.pages.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="segmented preview-mode">
          <button
            className={editing ? 'active' : ''}
            aria-pressed={editing}
            onClick={() => setEditing(true)}
          >
            <MousePointer2 size={14} /> Edit
          </button>
          <button
            className={!editing ? 'active' : ''}
            aria-pressed={!editing}
            onClick={() => setEditing(false)}
          >
            <Eye size={14} /> Preview
          </button>
        </div>
        <div className="viewport-controls">
          {presets.map((v) => (
            <button
              className={`icon-button ${viewport.width === v.width ? 'active' : ''}`}
              key={v.label}
              aria-label={`${v.label} preview`}
              title={`${v.label} · ${v.width} × ${v.height}`}
              onClick={() => setViewport({ width: v.width, height: v.height })}
            >
              <v.Icon size={15} />
            </button>
          ))}
        </div>
        <div className="actions">
          <button
            className="icon-button"
            aria-label="Replay animations"
            onClick={() => send({ type: 'replay' })}
          >
            <RefreshCw size={14} />
          </button>
          <button
            className="icon-button"
            aria-label={fullscreen ? 'Exit fullscreen preview' : 'Fullscreen preview'}
            onClick={onFullscreen}
          >
            {fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
      </div>
      <div className="preview-scroll" ref={container}>
        <div
          className="preview-frame"
          style={{ width: viewport.width * scale, height: viewport.height * scale }}
        >
          <iframe
            data-channel={channel}
            ref={frameRef}
            title="Your website live preview"
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            srcDoc={documentHtml}
            style={{
              width: viewport.width,
              height: viewport.height,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
          />
        </div>
      </div>
      <div className="preview-footer">
        <div className="dimensions">
          <NumericInput
            label="Custom preview width"
            value={viewport.width}
            min={280}
            max={5120}
            onCommit={(width) => setViewport((v) => ({ ...v, width }))}
          />
          <span>×</span>
          <NumericInput
            label="Custom preview height"
            value={viewport.height}
            min={240}
            max={5120}
            onCommit={(height) => setViewport((v) => ({ ...v, height }))}
          />
          <button
            className="icon-button"
            aria-label="Swap width and height"
            onClick={() =>
              setViewport((v) => ({
                width: Math.max(280, v.height),
                height: Math.max(240, v.width),
              }))
            }
          >
            <ArrowLeftRight size={13} />
          </button>
        </div>
        <div className="zoom-controls">
          <button
            className="icon-button"
            aria-label="Zoom out"
            onClick={() => {
              setFit(false);
              setZoom(Math.max(0.1, scale - 0.1));
            }}
          >
            <ZoomOut size={14} />
          </button>
          <span>{Math.round(scale * 100)}%</span>
          <button
            className="icon-button"
            aria-label="Zoom in"
            onClick={() => {
              setFit(false);
              setZoom(Math.min(2, scale + 0.1));
            }}
          >
            <ZoomIn size={14} />
          </button>
          <button className={`tiny-button ${fit ? 'active' : ''}`} onClick={() => setFit(!fit)}>
            Fit
          </button>
        </div>
      </div>
      <p className="preview-hint">
        {editing
          ? 'Click an element to edit it.'
          : 'Normal preview · custom code remains isolated.'}
      </p>
    </section>
  );
}
