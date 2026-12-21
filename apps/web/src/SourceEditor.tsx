import { useState, useEffect } from 'react';
import { preference, setPreference } from './storage';
import CodeMirror from '@uiw/react-codemirror';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { javascript } from '@codemirror/lang-javascript';
import { linter, type Diagnostic } from '@codemirror/lint';
import { syntaxTree } from '@codemirror/language';
import { type Config } from '../../../packages/shared/src/schema';
const syntaxCheck = linter((view) => {
  const diagnostics: Diagnostic[] = [];
  syntaxTree(view.state).iterate({
    enter(node) {
      if (node.type.isError && diagnostics.length < 12)
        diagnostics.push({
          from: node.from,
          to: node.to,
          severity: 'error',
          message: 'Check syntax near this position.',
        });
    },
  });
  return diagnostics;
});
export default function SourceEditor({
  projectId,
  code,
  onChange,
}: {
  projectId: string;
  code: Config['code'];
  onChange: (type: keyof Config['code'], value: string) => void;
}) {
  const [tab, setTab] = useState<keyof Config['code']>('html');
  useEffect(() => {
    void preference<keyof Config['code']>(`source-tab:${projectId}`, 'html').then(setTab);
  }, [projectId]);
  return (
    <div className="source-editor">
      <p className="inline-notice">
        Advanced code runs only inside the sandboxed preview and your exported site. It cannot
        access builder sessions. Embedded media and remote dependencies may require a network.
      </p>
      <div className="segmented">
        {(['html', 'css', 'js'] as const).map((t) => (
          <button
            key={t}
            className={tab === t ? 'active' : ''}
            onClick={() => {
              setTab(t);
              void setPreference(`source-tab:${projectId}`, t);
            }}
          >
            {t.toUpperCase()}
          </button>
        ))}
      </div>
      <p className="source-language-help">
        {
          {
            html: 'HTML describes your content and structure. Add markup here to extend every page.',
            css: 'CSS controls appearance: colors, spacing, typography and responsive layouts.',
            js: 'JavaScript adds interactions, such as opening a menu or responding to a click.',
          }[tab]
        }
      </p>
      <CodeMirror
        key={`${projectId}:${tab}`}
        theme="dark"
        aria-label={`Custom ${tab.toUpperCase()} source`}
        value={code[tab]}
        height="370px"
        extensions={[tab === 'html' ? html() : tab === 'css' ? css() : javascript(), syntaxCheck]}
        onChange={(value) => onChange(tab, value.slice(0, 200000))}
        basicSetup={{ lineNumbers: true, foldGutter: true, autocompletion: true }}
      />
      <button
        className="button outline small"
        onClick={() => {
          if (confirm(`Reset custom ${tab.toUpperCase()}? This can be undone.`)) onChange(tab, '');
        }}
      >
        Reset {tab.toUpperCase()}
      </button>
      <p className="fine-print">
        HTML extends the page content (or profile card in Portfolio). CSS and JavaScript are
        appended to the generated files. Syntax markers report parser errors; runtime errors appear
        beneath the preview.
      </p>
    </div>
  );
}
