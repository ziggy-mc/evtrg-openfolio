# Deployment

## Single server / PM2

Use Node.js 22+, npm, MongoDB 7+, and a directory writable only by the service user for assets. Run the application as an unprivileged dedicated user.

```sh
npm ci
npm run setup
npm run typecheck
npm run lint
npm test
npm run build
npm install -g pm2
pm2 start ecosystem.config.cjs
pm2 save
```

Configure `NODE_ENV=production`, an HTTPS `APP_URL`, a random `SESSION_SECRET`, `MONGODB_URI`, Discord credentials/callback URL, and an absolute `ASSET_DIRECTORY` in `.env`. Run PM2 from the repository root so `.env` and the static build resolve correctly. The PM2 configuration starts one API process and one cleanup worker, with cleanup disabled in the API. For a local-only deployment without MongoDB, start only the API (`pm2 start ecosystem.config.cjs --only openfolio-api`); cloud is optional. Use `pm2 startup` and follow its host-specific instructions to restore processes after reboot.

Use the [Nginx example](../deploy/nginx.conf) or [Apache example](../deploy/apache.conf), real TLS certificates, and `TRUST_PROXY=1` for one trusted proxy hop. Bind the API to `127.0.0.1` when a reverse proxy is on the same host. Firewall the API/MongoDB ports from the public internet. Set the reverse proxy body limit at least as large as `CLOUD_ASSET_BYTES` plus a small JSON allowance. Do not serve the private asset directory directly. It must be accessible only through the authenticated API.

Production defaults require HTTPS for secure session cookies. A LAN HTTP test should use development mode and should not carry production credentials.

## Docker Compose

```sh
cp .env.example .env
# Edit .env: APP_URL=https://your-domain, a random SESSION_SECRET,
# Discord credentials, exact callback URL, TRUST_PROXY=1.
docker compose up -d --build
```

Compose overrides the MongoDB URI and filesystem directory for the private network/volumes. MongoDB has no published port; the application is published only to the host loopback. Add your HTTPS reverse proxy or tunnel. The API's built-in cleanup worker is enabled; do not also start the PM2 worker in this deployment. Compose does not provision TLS or a public domain.

Docker requires a modern Compose version supporting health-based `depends_on`. The app runs as the unprivileged `node` user. Retain both named volumes when upgrading; `docker compose down -v` deletes their contents. Pin image digests and apply OS/dependency updates according to your operating policy.

## Cloudflare Tunnel

Install `cloudflared` using Cloudflare's supported package for your OS. Authenticate on your own host and create a tunnel/DNS route:

```sh
cloudflared tunnel login
cloudflared tunnel create openfolio
cloudflared tunnel route dns openfolio builder.example.com
```

Create a private cloudflared config using the generated tunnel ID and credentials path:

```yaml
tunnel: YOUR_TUNNEL_ID
credentials-file: /absolute/private/path/YOUR_TUNNEL_ID.json
ingress:
  - hostname: builder.example.com
    service: http://127.0.0.1:3001
  - service: http_status:404
```

Set the application `APP_URL=https://builder.example.com`, `DISCORD_CALLBACK_URL=https://builder.example.com/api/auth/discord/callback`, `NODE_ENV=production`, and the correct `TRUST_PROXY` hop count for your actual path. Register that same callback with Discord. Run `cloudflared tunnel run openfolio`; install it as a service using the platform-specific Cloudflare instructions. Keep the API on loopback and never publish the asset directory. Use Cloudflare's normal HTTPS protections; do not bypass application authentication for `/api/assets`.

Discord authentication is for private builder workspaces, not public website hosting. Publish exported websites separately.

## Health, upgrades, and maintenance

- `GET /api/health`: validates MongoDB connectivity when cloud is configured; responds with `{ok:true,cloud:true|false}`. It contains no private content or secrets.
- `GET /api/config`: public feature flags, quotas, retention durations, and instance name.
- `npm run admin -- status` (after building; also works inside the application container): aggregate account/workspace/session counts only.
- `npm run admin -- cleanup` (after building): expiry and orphan collection, safe to run repeatedly.
- `npm run worker`: standalone cleanup process, compiled by `npm run build`.

For upgrades: back up consistently, install the committed lockfile with `npm ci`, run checks, build, and `pm2 reload ecosystem.config.cjs --update-env` (or rebuild/restart Compose). Application code does not load dotenv-expand, so environment values are literal. Node uses UTC millisecond retention timestamps and MongoDB sessions use Date expiry plus a TTL index. Monitor cleanup failures and filesystem capacity without logging user code, session cookies, or credentials.

A single process uses in-memory per-IP request limits. If horizontally scaling, put a shared rate limiter at the reverse proxy and use shared asset storage. Atomic quotas/revisions remain MongoDB-based, but multi-host filesystem delivery needs deliberate shared storage. Do not increase project quotas beyond MongoDB's account-document bound. Configuration validates an aggregate 12 MiB document budget.

## Deploy an exported website

These options deploy a user's static website, independently of the builder application above. Choose Export Website in the editor, local dashboard, or cloud project list. Choose a target in the common dialog and extract the ZIP at your deployment repository's root; there is no enclosing folder. Keep a separate Download Project Backup ZIP to edit the project again.

### None

Upload index.html, css/, js/, and assets/ to any static host. No builder API, framework, Node process, Docker, or PM2 is required. Configure Nginx/Apache/GitHub Pages or another static host normally.

### Vercel

Select Vercel, extract the archive, commit the extracted files at the repository root, and import that repository as a Vercel project. Keep the root directory at the extracted website root. The included vercel.json is exactly:

```json
{
  "framework": null,
  "buildCommand": "mkdir -p public && cp -r index.html css js assets public/",
  "outputDirectory": "public"
}
```

No framework preset or dependency installation is needed. To verify locally, run that build command from the extracted directory and serve public/ with an ordinary static server. The archive includes all four required runtime paths even without uploaded media. A small assets/.gitkeep marker preserves an otherwise empty asset directory when committing to Git.

### Render

Select Render and commit the extracted files at the repository root. In Render, create a Blueprint from the repository's render.yaml. It defines a static site using type: web, runtime: static, the static copy command above, and staticPublishPath: ./public. It has no server start command or paid web-service plan requirement. Pick a unique service name in render.yaml if needed.

The generated fields were verified against Render's current [Blueprint specification](https://render.com/docs/blueprint-spec), [static-site documentation](https://render.com/docs/static-sites), and [official JSON schema](https://render.com/schema/render.yaml.json). The schema validated the generated configuration. Render account permissions, source-repository access, hostnames, and actual platform deployment remain your setup steps.

### Self-hosted (Node.js + PM2)

Select Self-hosted to include the dependency-free server and platform startup scripts. Install Node.js 22+, extract everything, then run npm start, double-click start-windows.bat, or run sh start-linux.sh / sh start-macos.sh. Open http://127.0.0.1:3000. No npm dependencies are required.

PM2 is optional: install PM2, then run pm2 start ecosystem.config.cjs and pm2 save from the extracted directory. The generated PM2 file runs only this website, not the builder or its cleanup worker. The server defaults to 127.0.0.1; set HOST=0.0.0.0 intentionally for network access and set PORT if needed. Use HTTPS and a reverse proxy publicly.

### Docker

Select Docker and run from the extracted directory:

```sh
docker build -t my-website .
docker run --rm -p 127.0.0.1:3000:3000 my-website
```

The image serves the same static files with Node.js 22 as the unprivileged node user. It needs no npm install, builder account, or database. Docker exports include only their Docker/server support files, not PM2 or operating-system launch scripts. Put public access behind HTTPS and a reverse proxy.
