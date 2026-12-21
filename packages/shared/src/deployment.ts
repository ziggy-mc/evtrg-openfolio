import { staticServer } from './static-server.js';
export const staticBuildCommand = 'mkdir -p public && cp -r index.html css js assets public/';
export const vercelConfiguration = {
  framework: null,
  buildCommand: staticBuildCommand,
  outputDirectory: 'public',
};
export type DeploymentFile = { content: string; executable?: boolean };
type DeploymentTarget = {
  label: string;
  description: string;
  files: Record<string, DeploymentFile>;
  keepEmptyAssets?: boolean;
};
const text = (content: string): DeploymentFile => ({ content });
const packageFile = text(
  JSON.stringify(
    {
      name: 'my-website',
      private: true,
      type: 'module',
      scripts: { start: 'node server.js' },
      engines: { node: '>=22' },
    },
    null,
    2,
  ) + '\n',
);
const unixStart: DeploymentFile = {
  content:
    '#!/bin/sh\ncd -- "$(dirname -- "$0")" || exit 1\ncommand -v node >/dev/null 2>&1 || { echo "Install Node.js 22 or newer from nodejs.org"; exit 1; }\nnode -e "if(Number(process.versions.node.split(\'.\')[0])<22)process.exit(1)" || { echo "Node.js 22 or newer is required"; exit 1; }\nexec node server.js\n',
  executable: true,
};
const nodeRuntime = { 'server.js': text(staticServer), 'package.json': packageFile };
export const deploymentTargets = {
  none: {
    label: 'None',
    description:
      'Plain HTML, CSS, JavaScript and runtime assets. Upload to any static host or configure deployment yourself.',
    files: {},
  },
  vercel: {
    keepEmptyAssets: true,
    label: 'Vercel',
    description:
      'A vanilla static website with vercel.json. The supplied command copies the website into public/; no framework or dependencies are required.',
    files: { 'vercel.json': text(JSON.stringify(vercelConfiguration, null, 2) + '\n') },
  },
  render: {
    keepEmptyAssets: true,
    label: 'Render',
    description:
      'A Render static-site Blueprint. Commit the extracted files at the repository root, then create a Blueprint from render.yaml.',
    // Official Blueprint spec: type web + runtime static, buildCommand, staticPublishPath.
    // https://render.com/docs/blueprint-spec (verified for this release)
    files: {
      'vercel.json': text(JSON.stringify(vercelConfiguration, null, 2) + '\n'),
      'render.yaml': text(
        `services:\n  - type: web\n    name: my-website\n    runtime: static\n    buildCommand: ${staticBuildCommand}\n    staticPublishPath: ./public\n`,
      ),
    },
  },
  selfHosted: {
    label: 'Self-hosted (Node.js + PM2)',
    description:
      'The static website plus a dependency-free Node.js server, optional PM2 configuration, and Windows/Linux/macOS launch scripts.',
    files: {
      ...nodeRuntime,
      'ecosystem.config.cjs': text(
        "module.exports={apps:[{name:'my-website',script:'server.js',env:{HOST:'127.0.0.1',PORT:3000}}]};\n",
      ),
      'start-linux.sh': unixStart,
      'start-macos.sh': unixStart,
      'start-windows.bat': text(
        '@echo off\r\ncd /d "%~dp0"\r\nwhere node >nul 2>nul\r\nif errorlevel 1 (echo Install Node.js 22 or newer from nodejs.org & pause & exit /b 1)\r\nnode -e "if(Number(process.versions.node.split(\'.\')[0])<22)process.exit(1)"\r\nif errorlevel 1 (echo Node.js 22 or newer is required & pause & exit /b 1)\r\nnode server.js\r\npause\r\n',
      ),
      'README.md': text(
        '# Your website\n\nThese are standalone static files. No builder, account, database, npm dependencies or build step is required.\n\nInstall Node.js 22+, extract the entire ZIP, then run npm start, double-click start-windows.bat, or run sh start-linux.sh / sh start-macos.sh. Open http://127.0.0.1:3000. The server binds to localhost by default. Set PORT to change the port; intentionally set HOST=0.0.0.0 to expose it on your network. Use HTTPS and a reverse proxy for public deployments.\n\nPM2 is optional: install it with npm install -g pm2, then run pm2 start ecosystem.config.cjs and pm2 save. Run these commands from the extracted directory.\n\nYou may also serve index.html, css/, js/ and assets/ with any static host. Keep a separate Project Backup if you want to edit this site in the builder again. External links, embeds and dependencies added in custom code still need their services.\n',
      ),
    },
  },
  docker: {
    keepEmptyAssets: true,
    label: 'Docker',
    description:
      'The static website plus a Node.js container, Dockerfile and deployment instructions. No PM2 or local startup scripts are included.',
    files: {
      ...nodeRuntime,
      Dockerfile: text(
        'FROM node:22-alpine\nWORKDIR /site\nCOPY --chown=node:node index.html package.json server.js ./\nCOPY --chown=node:node css/ ./css/\nCOPY --chown=node:node js/ ./js/\nCOPY --chown=node:node assets/ ./assets/\nUSER node\nENV HOST=0.0.0.0 PORT=3000\nEXPOSE 3000\nCMD ["node","server.js"]\n',
      ),
      '.dockerignore': text('.git\nnode_modules\n.env*\n*.log\npublic\n'),
      'README.md': text(
        '# Run your website with Docker\n\nExtract the ZIP and run these commands in its root directory:\n\n```sh\ndocker build -t my-website .\ndocker run --rm -p 127.0.0.1:3000:3000 my-website\n```\n\nOpen http://127.0.0.1:3000. The container runs the dependency-free server as an unprivileged user. Publish through HTTPS and a reverse proxy for public use. Choose an intentional host binding when exposing it beyond localhost. The underlying index.html, css/, js/ and assets/ also work on any static host. Keep a separate Project Backup to edit the site again. External links and user-added dependencies still require their services.\n',
      ),
    },
  },
} satisfies Record<string, DeploymentTarget>;
export type DeploymentTargetId = keyof typeof deploymentTargets;
export const deploymentTargetIds = Object.keys(deploymentTargets) as DeploymentTargetId[];
export function deploymentTarget(id: DeploymentTargetId, pageCount = 1): DeploymentTarget {
  if (!Object.hasOwn(deploymentTargets, id))
    throw new Error('Choose a supported deployment platform.');
  const target: DeploymentTarget = structuredClone(deploymentTargets[id]);
  if (pageCount > 1) {
    const command = staticBuildCommand.replace('index.html', '*.html');
    if (target.files['vercel.json'])
      target.files['vercel.json'] = text(
        JSON.stringify({ ...vercelConfiguration, buildCommand: command }, null, 2) + '\n',
      );
    if (target.files['render.yaml'])
      target.files['render.yaml'].content = target.files['render.yaml'].content.replace(
        staticBuildCommand,
        command,
      );
    if (target.files.Dockerfile)
      target.files.Dockerfile.content = target.files.Dockerfile.content.replace(
        'index.html package.json',
        '*.html package.json',
      );
  }
  return target;
}
export const exportContents = (id: DeploymentTargetId, pages = ['index.html']) => [
  ...pages,
  'css/',
  'js/',
  'assets/',
  ...Object.keys(deploymentTarget(id).files),
];
