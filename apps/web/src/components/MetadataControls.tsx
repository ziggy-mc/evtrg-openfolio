import type { ReactNode } from 'react';
import type { Config, LocalProject } from '../../../../packages/shared/src/schema';
import { websiteMetadata } from '../../../../packages/shared/src/metadata';
export function MetadataControls({
  project,
  urls,
  onChange,
  select,
}: {
  project: LocalProject;
  urls: Record<string, string>;
  onChange: (recipe: (m: NonNullable<Config['metadata']>) => void) => void;
  select: (
    label: string,
    id: string | undefined,
    change: (id: string | undefined) => void,
    kind?: string,
  ) => ReactNode;
}) {
  const m = project.config.metadata || {};
  const preview = websiteMetadata(project, urls);
  return (
    <div className="metadata-controls">
      <h3>Website metadata & embeds</h3>
      <p className="panel-help">
        Defaults follow your profile. Overrides are included as static tags in the exported website.
      </p>
      <label className="field">
        Website title
        <input
          value={m.title || ''}
          placeholder={project.config.profile.name}
          maxLength={200}
          onChange={(e) =>
            onChange((x) => {
              x.title = e.target.value;
            })
          }
        />
      </label>
      <label className="field">
        Website description
        <textarea
          value={m.description || ''}
          placeholder={project.config.profile.bio}
          maxLength={1000}
          onChange={(e) =>
            onChange((x) => {
              x.description = e.target.value;
            })
          }
        />
      </label>
      <label className="field">
        Public deployment URL
        <input
          type="url"
          value={m.publicUrl || ''}
          placeholder="https://example.com/my-site/"
          onChange={(e) =>
            onChange((x) => {
              x.publicUrl = e.target.value;
            })
          }
        />
      </label>
      <p className="panel-help">
        Use your website’s final public address. Social crawlers need absolute image URLs and a
        publicly reachable site. Without this address, image paths stay relative; social platforms
        may not display them. The builder address is never used.
      </p>
      {select(
        'Social preview image',
        m.image,
        (id) =>
          onChange((x) => {
            x.image = id;
          }),
        'image/',
      )}
      <label className="field">
        Embed theme color
        <input
          type="color"
          value={m.themeColor || project.config.typography.accent}
          onChange={(e) =>
            onChange((x) => {
              x.themeColor = e.target.value;
            })
          }
        />
      </label>
      <label className="field">
        Social card type
        <select
          aria-label="Social card type"
          value={m.card || 'summary'}
          onChange={(e) =>
            onChange((x) => {
              x.card = e.target.value as 'summary' | 'summary_large_image';
            })
          }
        >
          <option value="summary">Summary</option>
          <option value="summary_large_image">Large image</option>
        </select>
      </label>
      <div className="social-card" style={{ borderColor: preview.themeColor }}>
        {preview.image && <img src={preview.image} alt="Social card preview" />}
        <div>
          <small>{preview.url ? new URL(preview.url).hostname : 'Your public website'}</small>
          <strong>{preview.title}</strong>
          <p>{preview.description}</p>
        </div>
      </div>
      <h3>Browser favicon</h3>
      <label className="field">
        Favicon source
        <select
          aria-label="Favicon source"
          value={m.faviconMode || 'avatar'}
          onChange={(e) =>
            onChange((x) => {
              x.faviconMode = e.target.value as 'avatar' | 'custom' | 'none';
            })
          }
        >
          <option value="avatar">Profile picture (automatic)</option>
          <option value="custom">Custom image</option>
          <option value="none">Disabled</option>
        </select>
      </label>
      {m.faviconMode === 'custom' &&
        select(
          'Custom favicon',
          m.favicon,
          (id) =>
            onChange((x) => {
              x.favicon = id;
            }),
          'image/',
        )}
      <p className="panel-help">
        Exports create a compatible static PNG from image favicons, including GIFs. Your original
        file is preserved. Missing images use an initial icon.
      </p>
    </div>
  );
}
