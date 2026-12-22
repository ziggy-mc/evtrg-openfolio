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
  SlidersHorizontal,
} from 'lucide-react';
import { type LocalProject } from '../../../../packages/shared/src/schema';
import { renderProject } from '../../../../packages/shared/src/render';
import { preference, setPreference } from '../storage';
import { NumericInput } from './NumericInput';
import { openPreviewLink } from '../preview-links';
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
  compact,
  hidden,
}: {
  project: LocalProject;
  compact: boolean;
  hidden: boolean;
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
  const [viewport, setViewport] = useState(
      compact ? { width: 390, height: 844 } : { width: 900, height: 740 },
    ),
    [editing, setEditing] = useState(false),
    [fit, setFit] = useState<'comfortable' | 'width' | 'manual'>('comfortable'),
    [fixedHeight, setFixedHeight] = useState(false),
    [preferencesReady, setPreferencesReady] = useState(false),
    [zoom, setZoom] = useState(1),
    [bounds, setBounds] = useState({ width: 900, height: 740 });
  const settings = useRef<HTMLDetailsElement>(null);
  const automaticViewport = useRef(true);
  const initialCompact = useRef(compact).current;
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
    let active = true;
    type SavedViewport = {
      width: number;
      height: number;
      fixedHeight?: boolean;
      automatic?: boolean;
      zoom?: number;
      fit?: 'comfortable' | 'width' | 'manual';
    };
    const fallback = initialCompact ? { width: 390, height: 844 } : { width: 900, height: 740 };
    void preference<SavedViewport>('editor-viewport', fallback).then((saved) => {
      if (!active) return;
      const width = Math.min(5120, Math.max(280, Number(saved.width) || fallback.width));
      const height = Math.min(5120, Math.max(240, Number(saved.height) || fallback.height));
      automaticViewport.current =
        saved.automatic ??
        ((width === 900 && height === 740) ||
          (width === fallback.width &&
            height === fallback.height &&
            saved.fixedHeight === undefined));
      setViewport(automaticViewport.current ? fallback : { width, height });
      setFixedHeight(
        saved.fixedHeight ??
          (!automaticViewport.current &&
            !presets.some((p) => p.width === width && p.height === height)),
      );
      if (saved.fit && ['comfortable', 'width', 'manual'].includes(saved.fit)) setFit(saved.fit);
      if (Number.isFinite(saved.zoom)) setZoom(Math.min(2, Math.max(0.1, saved.zoom!)));
      setPreferencesReady(true);
    });
    return () => {
      active = false;
    };
  }, [initialCompact]);
  useEffect(() => {
    if (automaticViewport.current)
      setViewport(compact ? { width: 390, height: 844 } : { width: 900, height: 740 });
  }, [compact]);
  useEffect(() => {
    // Never overwrite the saved dimensions before the initial IndexedDB read finishes.
    if (preferencesReady)
      void setPreference('editor-viewport', {
        ...viewport,
        fixedHeight,
        zoom,
        fit,
        automatic: automaticViewport.current,
      });
  }, [viewport, fixedHeight, zoom, fit, preferencesReady]);
  useEffect(() => {
    const node = container.current;
    if (!node || hidden) return;
    const measure = () => {
      if (!node.clientWidth || !node.clientHeight) return; // Ignore hidden workspace measurements.
      const style = getComputedStyle(node);
      const next = {
        width: node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
        height: node.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
      };
      if (next.width > 0 && next.height > 0)
        setBounds((previous) =>
          Math.abs(previous.width - next.width) < 1 && Math.abs(previous.height - next.height) < 1
            ? previous
            : next,
        );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    const frame = requestAnimationFrame(measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [hidden, compact, fullscreen, viewport.width, viewport.height]);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!settings.current?.contains(event.target as Node))
        settings.current?.removeAttribute('open');
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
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
      if (event.data.type === 'openfolio-preview-link') {
        openPreviewLink(event, frameRef.current, channel);
        return;
      }
      if (event.data.type === 'openfolio-preview-page') {
        const page = project.config.pages?.find(
          (p) => p.id === event.data.pageId || `${p.slug}.html` === event.data.filename,
        );
        if (page) onPage?.(page.id);
      }
      if (event.data.type === 'preview-ready') {
        ready.current = true;
        send({ type: 'preview-connected' });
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
  const widthScale = Math.min(1, bounds.width / viewport.width);
  // Comfortable automatic sizing may pan a wide device. Only an explicit Fit to
  // width can reduce it further. Height never determines the zoom.
  const scale =
    fit === 'manual'
      ? zoom
      : fit === 'width'
        ? Math.max(0.05, widthScale)
        : Math.max(0.75, widthScale);
  const canvasHeight = fixedHeight
    ? viewport.height
    : Math.max(100, Math.floor(bounds.height / scale));
  const selectDevice = (width: number, height: number) => {
    automaticViewport.current = false;
    setViewport({ width, height });
  };
  const pageControls = (
    <>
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
    </>
  );
  const modeControls = (
    <>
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
    </>
  );
  const advancedControls = (
    <>
      <div className="preview-footer">
        <div className="dimensions">
          <NumericInput
            label="Custom preview width"
            value={viewport.width}
            min={280}
            max={5120}
            onCommit={(width) => {
              automaticViewport.current = false;
              setFixedHeight(true);
              setViewport((v) => ({ ...v, width }));
            }}
          />
          <span>×</span>
          <NumericInput
            label="Custom preview height"
            value={viewport.height}
            min={240}
            max={5120}
            onCommit={(height) => {
              automaticViewport.current = false;
              setFixedHeight(true);
              setViewport((v) => ({ ...v, height }));
            }}
          />
          <button
            className="icon-button"
            aria-label="Swap width and height"
            onClick={() => {
              automaticViewport.current = false;
              setFixedHeight(true);
              setViewport((v) => ({
                width: Math.max(280, v.height),
                height: Math.max(240, v.width),
              }));
            }}
          >
            <ArrowLeftRight size={13} />
          </button>
        </div>
        <div className="zoom-controls">
          <button
            className="icon-button"
            aria-label="Zoom out"
            onClick={() => {
              setFit('manual');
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
              setFit('manual');
              setZoom(Math.min(2, scale + 0.1));
            }}
          >
            <ZoomIn size={14} />
          </button>
          <button
            className={`tiny-button ${fit === 'width' ? 'active' : ''}`}
            onClick={() => setFit('width')}
          >
            Fit to width
          </button>
        </div>
      </div>
      <label className="preview-height-mode">
        <input
          type="checkbox"
          checked={fixedHeight}
          onChange={(e) => setFixedHeight(e.target.checked)}
        />
        Use exact canvas height
      </label>
    </>
  );
  return (
    <section className="preview-area" hidden={hidden}>
      <div className="preview-toolbar">
        {compact ? (
          <>
            <select
              aria-label="Preview device"
              className="preview-device-select"
              value={
                presets.find((v) => v.width === viewport.width && v.height === viewport.height)
                  ?.label || 'Custom'
              }
              onChange={(e) => {
                const device = presets.find((v) => v.label === e.target.value);
                if (device) selectDevice(device.width, device.height);
                else {
                  setFixedHeight(true);
                  if (settings.current) settings.current.open = true;
                }
              }}
            >
              {presets.map((v) => (
                <option key={v.label}>{v.label}</option>
              ))}
              <option value="Custom">Custom dimensions</option>
            </select>
            <button
              className={`preview-fit ${fit === 'width' ? 'active' : ''}`}
              onClick={() => setFit('width')}
              aria-label="Fit preview to width"
            >
              Fit width
            </button>
            <details
              ref={settings}
              className="preview-settings"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  e.currentTarget.open = false;
                  e.currentTarget.querySelector('summary')?.focus();
                }
              }}
            >
              <summary aria-label="Preview settings">
                <SlidersHorizontal size={19} />
              </summary>
              <div className="preview-settings-content">
                <h3>Preview settings</h3>
                {pageControls}
                {modeControls}
                {advancedControls}
                <button className="button outline" onClick={() => send({ type: 'replay' })}>
                  <RefreshCw size={16} />
                  Replay animations
                </button>
                <button
                  className="button outline"
                  onClick={() => {
                    if (settings.current) settings.current.open = false;
                  }}
                >
                  Done
                </button>
              </div>
            </details>
          </>
        ) : (
          <>
            {pageControls}
            {modeControls}
            <div className="viewport-controls">
              {presets.map((v) => (
                <button
                  className={`icon-button ${viewport.width === v.width ? 'active' : ''}`}
                  key={v.label}
                  aria-label={`${v.label} preview`}
                  title={`${v.label} · ${v.width} × ${v.height}`}
                  onClick={() => selectDevice(v.width, v.height)}
                >
                  <v.Icon size={15} />
                </button>
              ))}
            </div>
          </>
        )}
        <div className="actions">
          {!compact && (
            <button
              className="icon-button"
              aria-label="Replay animations"
              onClick={() => send({ type: 'replay' })}
            >
              <RefreshCw size={14} />
            </button>
          )}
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
          style={{ width: viewport.width * scale, height: canvasHeight * scale }}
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
              height: canvasHeight,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
          />
        </div>
      </div>
      {!compact && advancedControls}
      <p className="preview-hint" hidden={compact}>
        {editing
          ? 'Click an element to edit it.'
          : 'Normal preview · custom code remains isolated.'}
      </p>
    </section>
  );
}
