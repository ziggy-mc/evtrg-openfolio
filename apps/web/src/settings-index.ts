export const settingIndex: { label: string; category: string; keywords: string }[] = Object.entries(
  {
    profile: [
      'Display name',
      'Biography',
      'Pronouns',
      'Custom information',
      'Status',
      'Badges',
      'Profile picture',
      'Picture size',
      'Picture shape',
      'Profile banner',
      'Avatar alignment',
      'Crop horizontal position',
      'Crop vertical position',
      'Crop zoom',
    ],
    background: [
      'Background type',
      'Base color',
      'Second color',
      'Background file',
      'Background sizing',
      'Background behavior',
      'Background blur',
      'Overlay color',
      'Overlay opacity',
      'Background position',
      'Gradient angle',
      'Image horizontal position',
      'Image vertical position',
    ],
    layout: [
      'Content width',
      'Card height (0 = auto)',
      'Card position',
      'Text alignment',
      'Padding',
      'Section spacing',
      'Corner radius',
      'Card color',
      'Card opacity',
      'Border color',
      'Border width',
      'Shadow',
      'Glow',
      'Glass blur',
      'Mobile content width',
      'Page spacing',
    ],
    typography: [
      'Font family',
      'Text color',
      'Accent / link color',
      'Text size',
      'Font weight',
      'Letter spacing',
      'Line height',
      'Text shadow',
      'Custom font',
      'Text gradient second color',
    ],
    animations: [
      'Entrance animation',
      'Duration',
      'Delay',
      'Intensity',
      'Easing',
      'Stagger sections',
      'Link hover lift',
      'Animated name',
      'Moving gradient',
      'Animated border',
      'Animation speed',
      'Animation direction',
    ],
    effects: [
      'Particle preset',
      'Particle count',
      'Particle speed',
      'Cursor-following glow',
      'Subtle parallax',
      'Interactive 3D card tilt',
    ],
    buttons: [
      'Heading / label',
      'Button icon',
      'Button background',
      'Button text color',
      'Button border color',
      'Button border thickness',
      'Button opacity',
      'Button radius',
      'Button width (%)',
      'Button minimum height',
      'Horizontal padding',
      'Vertical padding',
      'Button glow',
      'Button shadow',
      'Button alignment',
      'Button hover effect',
      'Button entrance effect',
    ],
    footer: [
      'Show footer',
      'Footer text / copyright',
      'Footer link',
      'Footer color',
      'Footer text size',
    ],
    settings: ['Enable entrance screen', 'Entrance text'],
    metadata: [
      'Website title',
      'Website description',
      'Public deployment URL',
      'Social preview image',
      'Embed theme color',
      'Social card type',
      'Favicon source',
      'Custom favicon',
    ],
  },
).flatMap(([category, labels]) =>
  labels.map((label) => ({
    label,
    category,
    keywords:
      category === 'metadata'
        ? 'website settings embed opengraph twitter favicon seo'
        : category === 'layout'
          ? 'card layout spacing dimensions'
          : category === 'background'
            ? 'background image video gif wallpaper fixed scroll cover contain stretch'
            : category,
  })),
);
export const searchSettings = (query: string) =>
  settingIndex
    .filter((s) =>
      query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((word) =>
          (s.label + ' ' + s.category + ' ' + s.keywords).toLowerCase().includes(word),
        ),
    )
    .slice(0, 12);
