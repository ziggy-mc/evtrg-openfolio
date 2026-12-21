import { supportsCloud } from '../../../packages/shared/src/projects.js';
import { projectContent } from '../../../packages/shared/src/project-content.js';
import express, { type Request, type Response, type NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { mkdir, writeFile, rename, rm, readFile } from 'node:fs/promises';
import path from 'node:path';
import { z, ZodError } from 'zod';
import { projectSchema, idSchema } from '../../../packages/shared/src/schema.js';
import {
  meaningfulEdit,
  deliberateReturn,
  activateVacation,
  expired,
} from '../../../packages/shared/src/retention.js';
import { type AppConfig } from './config.js';
import { type Store, type Account, type Session, ApiError } from './store.js';
import { verifyAsset } from './assets.js';
const hash = (v: string) => createHash('sha256').update(v).digest('hex');
export const projectHash = (v: unknown) => hash(JSON.stringify(v));
const equal = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
declare module 'express-serve-static-core' {
  interface Locals {
    session?: Session;
    account?: Account;
    previewNonce: string;
  }
}
export function createApp(config: AppConfig, store?: Store) {
  const app = express();
  app.locals.setCloudStore = (value: Store | undefined) => {
    store = value;
  };
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use((_req, res, next) => {
    res.locals.previewNonce = randomBytes(24).toString('base64');
    next();
  });
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", (_req, res) => `'nonce-${(res as Response).locals.previewNonce}'`],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://cdn.discordapp.com'],
          mediaSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'", 'data:', 'blob:'],
          frameSrc: [
            "'self'",
            'blob:',
            'https://www.youtube-nocookie.com',
            'https://open.spotify.com',
          ],
          connectSrc: ["'self'"],
          workerSrc: ["'self'", 'blob:'],
          objectSrc: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'self'"],
          upgradeInsecureRequests: config.production ? [] : null,
        },
      },
      crossOriginEmbedderPolicy: false,
      referrerPolicy: { policy: 'no-referrer' },
      strictTransportSecurity: config.production ? undefined : false,
    }),
  );
  app.use(cookieParser(config.sessionSecret));
  const api = express.Router();
  app.use('/api', api);
  api.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  api.use(
    rateLimit({ windowMs: 60000, limit: 150, standardHeaders: 'draft-8', legacyHeaders: false }),
  );
  api.get('/health', async (_req, res) => {
    if (store) {
      await store.db.command({ ping: 1 });
    }
    res
      .status(config.mongoUri && !store ? 503 : 200)
      .json({ ok: !config.mongoUri || !!store, cloud: !!store });
  });
  api.get('/config', (_req, res) =>
    res.json({
      cloud: !!store,
      cloudStatus: store ? 'ready' : config.mongoUri ? 'unavailable' : 'disabled',
      discord: !!store && !!config.discordId && !!config.discordSecret,
      limits: {
        projects: config.maxProjects,
        assetBytes: config.maxAssetBytes,
        projectBytes: config.maxProjectBytes,
      },
      retention: {
        normalDays: config.normalDays,
        vacationDays: config.vacationDays,
        cooldownDays: config.cooldownDays,
      },
      branding: { name: config.name },
    }),
  );
  const cookie = config.production ? '__Host-openfolio' : 'openfolio_session';
  const options = {
    httpOnly: true,
    secure: config.production,
    sameSite: 'lax' as const,
    path: '/',
  };
  const cloud = (_req: Request, _res: Response, next: NextFunction) => {
    if (!store)
      throw new ApiError(
        503,
        config.mongoUri ? 'CLOUD_UNAVAILABLE' : 'CLOUD_DISABLED',
        config.mongoUri
          ? 'The cloud backend is unavailable. Local editing and exports remain available.'
          : 'Cloud storage is not configured. The local builder is fully available.',
      );
    next();
  };
  const auth = async (req: Request, res: Response, next: NextFunction) => {
    const token = req.cookies[cookie];
    if (typeof token !== 'string')
      throw new ApiError(401, 'SIGN_IN', 'Sign in with Discord to use cloud storage');
    const session = await store!.sessions.findOne({
      _id: hash(token),
      expiresAt: { $gt: new Date() },
    });
    if (!session)
      throw new ApiError(401, 'SESSION_EXPIRED', 'Your session expired. Sign in again.');
    const account = await store!.expire(session.userId);
    if (!account) throw new ApiError(401, 'SESSION_EXPIRED', 'Please sign in again');
    res.locals.session = session;
    res.locals.account = account;
    next();
  };
  const csrf = (req: Request, res: Response, next: NextFunction) => {
    if (
      req.get('origin') !== config.appUrl ||
      !equal(req.get('x-csrf-token') || '', res.locals.session!.csrf)
    )
      throw new ApiError(403, 'CSRF', 'Request origin or security token is invalid');
    next();
  };
  const json = express.json({ limit: config.maxProjectBytes + 65536 });
  api.get(
    '/auth/discord',
    cloud,
    rateLimit({ windowMs: 60000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false }),
    (_req, res) => {
      if (!config.discordId || !config.discordSecret)
        throw new ApiError(
          503,
          'OAUTH_DISABLED',
          'Discord authentication has not been configured by this instance operator',
        );
      const state = randomBytes(32).toString('hex');
      res.cookie('oauth_state', state, { ...options, signed: true, maxAge: 600000 });
      const u = new URL('https://discord.com/oauth2/authorize');
      u.search = new URLSearchParams({
        client_id: config.discordId,
        redirect_uri: config.discordCallback,
        response_type: 'code',
        scope: 'identify',
        state,
      }).toString();
      res.redirect(u.href);
    },
  );
  api.get('/auth/discord/callback', cloud, async (req, res) => {
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const expected = req.signedCookies.oauth_state;
    res.clearCookie('oauth_state', options);
    if (
      !state ||
      typeof expected !== 'string' ||
      !equal(state, expected) ||
      typeof req.query.code !== 'string'
    )
      throw new ApiError(
        400,
        'OAUTH_STATE',
        'Sign-in could not be verified. Start again from the sign-in page.',
      );
    const response = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.discordId,
        client_secret: config.discordSecret,
        grant_type: 'authorization_code',
        code: req.query.code,
        redirect_uri: config.discordCallback,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok)
      throw new ApiError(
        502,
        'OAUTH_FAILED',
        'Discord did not complete sign-in. Please try again.',
      );
    const token = z.object({ access_token: z.string() }).parse(await response.json());
    let user: { id: string; username: string; avatar: string | null };
    try {
      const r = await fetch('https://discord.com/api/users/@me', {
        headers: { Authorization: `Bearer ${token.access_token}` },
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw new Error();
      user = z
        .object({
          id: z.string().regex(/^\d{1,30}$/),
          username: z.string().max(100),
          avatar: z
            .string()
            .regex(/^(a_)?[a-f0-9]{32}$/)
            .nullable()
            .default(null),
        })
        .parse(await r.json());
    } finally {
      await fetch('https://discord.com/api/oauth2/token/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: config.discordId,
          client_secret: config.discordSecret,
          token: token.access_token,
          token_type_hint: 'access_token',
        }),
        signal: AbortSignal.timeout(5000),
      }).catch(() => undefined);
    }
    await store!.account(user.id, user.username);
    await store!.expire(user.id);
    await store!.mutate(user.id, (a) => {
      a.name = user.username;
      a.avatar = user.avatar;
      a.retention = deliberateReturn(a.retention, Date.now(), config.normalDays);
    });
    const raw = randomBytes(32).toString('hex');
    await store!.sessions.insertOne({
      _id: hash(raw),
      userId: user.id,
      csrf: randomBytes(32).toString('hex'),
      expiresAt: new Date(Date.now() + config.sessionDays * 86400000),
    });
    res.cookie(cookie, raw, { ...options, maxAge: config.sessionDays * 86400000 });
    res.redirect('/dashboard');
  });
  api.use(cloud, auth);
  api.use((req, res, next) => {
    const expected = req.get('x-workspace-generation');
    if (expected && req.path !== '/logout' && expected !== res.locals.account!.generation)
      throw new ApiError(
        410,
        'WORKSPACE_EXPIRED',
        'The signed-in cloud workspace changed. Local files are safe.',
      );
    next();
  });
  const describe = async (a: Account, s: Session) => ({
    name: a.name,
    avatarUrl: a.avatar
      ? `https://cdn.discordapp.com/avatars/${a._id}/${a.avatar}.${a.avatar.startsWith('a_') ? 'gif' : 'png'}?size=80`
      : undefined,
    csrf: s.csrf,
    generation: a.generation,
    consent: a.consent,
    retention: a.retention,
    active: a.active,
    usedBytes: a.assets.reduce((sum, x) => sum + x.size, 0),
    assets: await store!.assetManifest(a),
    projects: a.projects.map((p) => ({
      id: p.document.id,
      title: p.document.title,
      updatedAt: p.document.updatedAt,
      revision: p.revision,
    })),
    limits: {
      projects: config.maxProjects,
      assetBytes: config.maxAssetBytes,
      projectBytes: config.maxProjectBytes,
    },
  });
  api.get('/me', async (_req, res) =>
    res.json(await describe(res.locals.account!, res.locals.session!)),
  );
  api.post('/return', csrf, async (_req, res) => {
    const a = await store!.mutate(res.locals.session!.userId, (a) => {
      a.retention = deliberateReturn(a.retention, Date.now(), config.normalDays);
    });
    res.json(await describe(a, res.locals.session!));
  });
  api.post('/consent', csrf, json, async (req, res) => {
    if (req.body?.accept !== true)
      throw new ApiError(400, 'CONSENT', 'Explicit consent is required');
    const a = await store!.mutate(res.locals.session!.userId, (a) => {
      a.consent = true;
    });
    res.json(await describe(a, res.locals.session!));
  });
  api.post('/logout', csrf, async (_req, res) => {
    await store!.sessions.deleteOne({ _id: res.locals.session!._id });
    res.clearCookie(cookie, options);
    res.json({ ok: true });
  });
  const previewAccess = async (id: unknown, owner: string) => {
    const grant = await store!.previews.findOne({
      _id: idSchema.parse(id),
      owner,
      expiresAt: { $gt: new Date() },
    });
    if (!grant)
      throw new ApiError(
        403,
        'PREVIEW_FORBIDDEN',
        'This private preview is unavailable for this account.',
      );
    return grant;
  };
  api.post('/previews', csrf, json, async (req, res) => {
    const { projectId, previewId } = z
      .object({ projectId: idSchema, previewId: idSchema.optional() })
      .strict()
      .parse(req.body);
    const owner = res.locals.session!.userId;
    const expiresAt = new Date(Date.now() + config.sessionDays * 86400000);
    const previous =
      previewId &&
      (await store!.previews.findOne({
        _id: previewId,
        owner,
        projectId,
        expiresAt: { $gt: new Date() },
      }));
    if (previous) {
      await store!.previews.updateOne({ _id: previous._id, owner }, { $set: { expiresAt } });
      res.json({ id: previous._id, projectId, expiresAt });
      return;
    }
    if ((await store!.previews.countDocuments({ owner, expiresAt: { $gt: new Date() } })) >= 30)
      throw new ApiError(
        409,
        'PREVIEW_LIMIT',
        'Revoke an older private preview before creating another.',
      );
    const id = randomUUID();
    await store!.previews.insertOne({ _id: id, owner, projectId, expiresAt });
    res.status(201).json({ id, projectId, expiresAt });
  });
  api.get('/previews/:id', async (req, res) => {
    const grant = await previewAccess(req.params.id, res.locals.session!.userId);
    res.json({ id: grant._id, projectId: grant.projectId, expiresAt: grant.expiresAt });
  });
  api.delete('/previews/:id', csrf, async (req, res) => {
    const grant = await previewAccess(req.params.id, res.locals.session!.userId);
    await store!.previews.deleteOne({ _id: grant._id, owner: grant.owner });
    res.json({ ok: true });
  });
  api.post('/vacation', csrf, async (_req, res) => {
    const a = await store!.mutate(res.locals.session!.userId, (a) => {
      if (!a.active || expired(a.retention, Date.now()))
        throw new ApiError(
          400,
          'NO_WORKSPACE',
          'Save a cloud project before activating Extended Retention',
        );
      try {
        a.retention = activateVacation(
          a.retention,
          Date.now(),
          config.vacationDays,
          config.cooldownDays,
        );
      } catch {
        throw new ApiError(409, 'COOLDOWN', 'Extended Retention is not yet available');
      }
    });
    res.json(await describe(a, res.locals.session!));
  });
  api.get('/projects/:id', async (req, res) => {
    const id = idSchema.parse(req.params.id);
    const a = res.locals.account!;
    const p = a.projects.find((p) => p.document.id === id);
    if (!p) throw new ApiError(404, 'NOT_FOUND', 'Cloud project was not found');
    res.json({
      ...p,
      receipts: undefined,
      contentHash: hash(projectContent(p.document)),
      generation: a.generation,
      assets: (await store!.assetManifest(a)).filter((asset) =>
        p.document.assets.some((m) => m.id === asset.id),
      ),
    });
  });
  api.put('/projects/:id', csrf, json, async (req, res) => {
    const body = z
      .object({
        document: projectSchema,
        mutationId: z.string().uuid().optional(),
        revision: z.number().int().min(0),
        generation: z.string().uuid(),
      })
      .parse(req.body);
    if (!supportsCloud(body.document))
      throw new ApiError(
        403,
        'PROJECT_LOCAL_ONLY',
        'Showcase projects are local-only. Export or back up this project instead. Existing cloud copies remain untouched.',
      );
    if (body.document.id !== req.params.id)
      throw new ApiError(400, 'ID_MISMATCH', 'Project identifiers differ');
    const serialized = JSON.stringify(body.document);
    if (Buffer.byteLength(serialized) > config.maxProjectBytes)
      throw new ApiError(
        413,
        'PROJECT_QUOTA',
        'Project configuration exceeds the cloud project limit. Your local project is safe.',
      );
    const id = res.locals.session!.userId;
    await store!.requireCurrent(id, body.generation);
    const digest = hash(projectContent(body.document));
    const account = await store!.mutate(id, (a) => {
      if (a.generation !== body.generation || (a.active && expired(a.retention, Date.now())))
        throw new ApiError(
          410,
          'WORKSPACE_EXPIRED',
          'Cloud workspace expired. Local copies are safe.',
        );
      if (!a.consent)
        throw new ApiError(403, 'CONSENT', 'Review and accept the cloud retention policy first');
      const index = a.projects.findIndex((p) => p.document.id === body.document.id);
      const existing = a.projects[index];
      if (
        existing &&
        ((existing.document.config.pages && !body.document.config.pages) ||
          (existing.document.config.projectType && !body.document.config.projectType))
      )
        throw new ApiError(
          409,
          'CLIENT_OUTDATED',
          'This editor did not preserve the project type or pages. Refresh the builder before saving. Your cloud copy is unchanged.',
        );
      if (
        existing?.document.config.projectType &&
        body.document.config.projectType !== existing.document.config.projectType &&
        body.document.config.projectType !== 'scratch'
      )
        throw new ApiError(
          409,
          'PROJECT_TYPE_CHANGE',
          'Expand to From Scratch to retain all existing components. This cloud copy is unchanged.',
        );
      const receipt = body.mutationId && existing?.receipts?.find((r) => r.id === body.mutationId);
      if (receipt) {
        if (receipt.hash !== digest)
          throw new ApiError(
            409,
            'MUTATION_REUSED',
            'A save identifier was reused with different content.',
          );
        return;
      }
      // Accept retries and unchanged documents even with a stale base revision.
      if (existing && projectContent(existing.document) === projectContent(body.document)) return;
      if ((existing?.revision || 0) !== body.revision)
        throw new ApiError(
          409,
          'REVISION_CONFLICT',
          'Another device changed this project. Download the cloud version and keep your local copy.',
        );
      if (!existing && a.projects.length >= config.maxProjects)
        throw new ApiError(
          409,
          'PROJECT_QUOTA',
          'Your cloud workspace is full. Local projects are unlimited.',
        );
      const next = {
        document: body.document,
        revision: (existing?.revision || 0) + 1,
        hash: digest,
        receipts: [
          ...(existing?.receipts || []),
          ...(body.mutationId ? [{ id: body.mutationId, hash: digest }] : []),
        ].slice(-64),
      };
      if (index < 0) a.projects.push(next);
      else a.projects[index] = next;
      a.active = true;
      a.retention = meaningfulEdit(a.retention, Date.now(), config.normalDays);
    });
    const p = account.projects.find((p) => p.document.id === body.document.id)!;
    res.json({
      revision: p.revision,
      hash: p.hash,
      contentHash: hash(projectContent(p.document)),
      generation: account.generation,
    });
  });
  api.delete('/projects/:id', csrf, async (req, res) => {
    const id = idSchema.parse(req.params.id);
    const generation = z.string().uuid().parse(req.get('x-workspace-generation'));
    const revision = z.coerce.number().int().min(1).parse(req.get('x-project-revision'));
    const owner = res.locals.session!.userId;
    await store!.requireCurrent(owner, generation);
    const removed: string[] = [];
    const removedFiles: string[] = [];
    await store!.mutate(owner, (a) => {
      removed.length = 0;
      removedFiles.length = 0;
      if (a.generation !== generation || expired(a.retention, Date.now()))
        throw new ApiError(410, 'WORKSPACE_EXPIRED', 'Workspace expired');
      const p = a.projects.find((p) => p.document.id === id);
      if (!p) throw new ApiError(404, 'NOT_FOUND', 'Project not found');
      if (p.revision !== revision)
        throw new ApiError(
          409,
          'REVISION_CONFLICT',
          'Cloud revision changed. Refresh before deleting.',
        );
      a.projects = a.projects.filter((p) => p.document.id !== id);
      for (const asset of a.assets) {
        if (asset.projectId === id) {
          const other = a.projects.find((p) => p.document.assets.some((m) => m.id === asset.id));
          if (other) asset.projectId = other.document.id;
          else {
            removed.push(asset.id);
            removedFiles.push(asset.fileId || asset.id);
          }
        }
      }
      a.assets = a.assets.filter((x) => !removed.includes(x.id));
      a.retention = meaningfulEdit(a.retention, Date.now(), config.normalDays);
    });
    await Promise.all(
      removedFiles.map((assetId) => rm(store!.path(owner, generation, assetId), { force: true })),
    );
    res.json({ ok: true });
  });
  api.post(
    '/assets/:id',
    csrf,
    express.raw({ type: 'application/octet-stream', limit: config.maxAssetBytes }),
    async (req, res) => {
      const id = idSchema.parse(req.params.id);
      const generation = z.string().uuid().parse(req.get('x-workspace-generation'));
      const projectId = idSchema.parse(req.get('x-project-id'));
      const name = z
        .string()
        .min(1)
        .max(180)
        .parse(decodeURIComponent(req.get('x-file-name') || ''));
      if (!Buffer.isBuffer(req.body) || !req.body.length)
        throw new ApiError(400, 'EMPTY_FILE', 'File is empty');
      const bytes: Buffer = req.body;
      const verified = await verifyAsset(bytes, name);
      const owner = res.locals.session!.userId;
      const before = await store!.requireCurrent(owner, generation);
      const targetProject = before.projects.find((p) => p.document.id === projectId);
      if (targetProject && !supportsCloud(targetProject.document))
        throw new ApiError(
          403,
          'PROJECT_LOCAL_ONLY',
          'Cloud asset uploads are unavailable for Showcase projects.',
        );
      const previous = before.assets.find((x) => x.id === id);
      const available = previous && (await store!.assetAvailable(before, previous));
      const directory = path.dirname(store!.path(owner, generation, id));
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const fileId = randomUUID();
      const temporary = path.join(directory, `.${fileId}.tmp`);
      await writeFile(temporary, bytes, { mode: 0o600 });
      let reserved = false;
      try {
        const a = await store!.mutate(owner, (a) => {
          if (a.generation !== generation || expired(a.retention, Date.now()))
            throw new ApiError(410, 'WORKSPACE_EXPIRED', 'Workspace expired');
          if (a.projects.some((p) => p.document.id === projectId && !supportsCloud(p.document)))
            throw new ApiError(
              403,
              'PROJECT_LOCAL_ONLY',
              'Cloud asset uploads are unavailable for Showcase projects.',
            );
          if (!a.consent || !a.projects.some((p) => p.document.id === projectId))
            throw new ApiError(
              400,
              'PROJECT_REQUIRED',
              'Explicitly save this project to cloud before synchronizing assets',
            );
          const old = a.assets.find((x) => x.id === id);
          if (old) {
            if (old.hash !== verified.hash)
              throw new ApiError(
                409,
                'ASSET_EXISTS',
                'Asset identifier already exists; replace the local asset with a new identifier',
              );
            if (old.ready && available && old.fileId === previous?.fileId) return;
            if (
              old.fileId !== previous?.fileId ||
              (!old.ready && old.createdAt > Date.now() - 60000)
            )
              throw new ApiError(
                503,
                'ASSET_BUSY',
                'File synchronization is still in progress; retry shortly.',
              );
            a.assets = a.assets.filter((x) => x.id !== id);
          }
          if (a.assets.reduce((sum, x) => sum + x.size, 0) + bytes.length > config.maxAssetBytes)
            throw new ApiError(
              409,
              'ASSET_QUOTA',
              'Cloud storage is full. This asset remains on your device.',
            );
          a.assets.push({
            id,
            name,
            mime: verified.mime,
            size: bytes.length,
            hash: verified.hash,
            ready: false,
            fileId,
            createdAt: Date.now(),
            projectId,
          });
        });
        if (a.assets.find((x) => x.id === id)?.ready) {
          res.json({ id, hash: verified.hash, size: bytes.length, generation, ready: true });
          return;
        }
        reserved = true;
        await rename(temporary, store!.path(owner, generation, fileId));
        await store!.mutate(owner, (a) => {
          const m = a.assets.find((x) => x.id === id);
          if (
            a.generation !== generation ||
            !m ||
            m.fileId !== fileId ||
            expired(a.retention, Date.now())
          )
            throw new ApiError(
              410,
              'WORKSPACE_EXPIRED',
              'Workspace expired during synchronization',
            );
          m.ready = true;
          a.retention = meaningfulEdit(a.retention, Date.now(), config.normalDays);
        });
        res
          .status(201)
          .json({ id, hash: verified.hash, size: bytes.length, generation, ready: true });
      } catch (error) {
        if (reserved) {
          await rm(store!.path(owner, generation, fileId), { force: true });
          await store!
            .mutate(owner, (a) => {
              if (a.generation === generation)
                a.assets = a.assets.filter((x) => x.fileId !== fileId);
            })
            .catch(() => undefined);
        }
        throw error;
      } finally {
        await rm(temporary, { force: true });
      }
    },
  );
  api.get('/assets/:id', async (req, res) => {
    const id = idSchema.parse(req.params.id);
    const a = res.locals.account!;
    const asset = a.assets.find((x) => x.id === id && x.ready);
    if (
      !asset ||
      !a.active ||
      expired(a.retention, Date.now()) ||
      !(await store!.assetAvailable(a, asset))
    )
      throw new ApiError(404, 'NOT_FOUND', 'Cloud asset is unavailable');
    res.setHeader('Content-Type', asset.mime);
    res.setHeader('Content-Disposition', `attachment; filename="${id}"`);
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.sendFile(store!.path(a._id, a.generation, asset.fileId || id));
  });
  api.delete('/assets/:id', csrf, async (req, res) => {
    const id = idSchema.parse(req.params.id);
    const generation = z.string().uuid().parse(req.get('x-workspace-generation'));
    const owner = res.locals.session!.userId;
    await store!.requireCurrent(owner, generation);
    let fileId = id;
    const projectId =
      req.query.projectId === undefined ? undefined : idSchema.parse(req.query.projectId);
    await store!.mutate(owner, (a) => {
      if (
        projectId &&
        a.projects.some(
          (p) => p.document.id !== projectId && p.document.assets.some((m) => m.id === id),
        )
      )
        throw new ApiError(
          409,
          'ASSET_SHARED',
          'Cloud copy retained because another cloud project uses this asset. That project was not changed.',
        );
      if (a.generation !== generation || expired(a.retention, Date.now()))
        throw new ApiError(410, 'WORKSPACE_EXPIRED', 'Workspace expired');
      const asset = a.assets.find((x) => x.id === id);
      if (!asset) throw new ApiError(404, 'NOT_FOUND', 'Asset not found');
      fileId = asset.fileId || asset.id;
      a.assets = a.assets.filter((x) => x.id !== id);
      a.retention = meaningfulEdit(a.retention, Date.now(), config.normalDays);
    });
    await rm(store!.path(owner, generation, fileId), { force: true });
    res.json({ ok: true });
  });
  api.delete('/account', csrf, async (_req, res) => {
    const id = res.locals.session!.userId;
    await store!.accounts.deleteOne({ _id: id });
    await store!.sessions.deleteMany({ userId: id });
    await store!.previews.deleteMany({ owner: id });
    await rm(path.join(config.assetDir, id), { recursive: true, force: true });
    res.clearCookie(cookie, options);
    res.json({ ok: true });
  });
  api.use((_req, _res) => {
    throw new ApiError(404, 'NOT_FOUND', 'API route not found');
  });
  const web = path.resolve(config.root, 'apps/web/dist');
  const shell = async (_req: Request, res: Response) => {
    const html = await readFile(path.join(web, 'index.html'), 'utf8');
    res.setHeader('Cache-Control', _req.path.startsWith('/preview/') ? 'no-store' : 'no-cache');
    res
      .type('html')
      .send(
        html.replace(
          '<head>',
          `<head><meta name="preview-nonce" content="${res.locals.previewNonce}">`,
        ),
      );
  };
  app.get('/preview/:id', cloud, auth, async (req, res) => {
    await previewAccess(req.params.id, res.locals.session!.userId);
    await shell(req, res);
  });
  app.use('/preview', () => {
    throw new ApiError(404, 'PREVIEW_NOT_FOUND', 'Private preview unavailable.');
  });
  app.get('/index.html', shell);
  app.use(
    express.static(web, {
      index: false,
      maxAge: config.production ? '1h' : 0,
      setHeaders: (res, file) => {
        if (file.endsWith('sw.js') || file.endsWith('index.html'))
          res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );
  app.use('/assets', (_req, res) => {
    res
      .status(404)
      .type('text')
      .send('This build asset is unavailable. Reload the builder to use the current build.');
  });
  app.get('/{*path}', shell);
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    let status = 500,
      code = 'SERVER_ERROR',
      message = 'Request failed. Please try again.';
    if (error instanceof ApiError) {
      ({ status, code, message } = error);
    } else if (error instanceof ZodError) {
      status = 400;
      code = 'VALIDATION';
      message = error.issues
        .map((x) => `${x.path.join('.')}: ${x.message}`)
        .join('; ')
        .slice(0, 500);
    } else if (error && typeof error === 'object' && 'status' in error) {
      status = Number(error.status) || 500;
      code = status === 413 ? 'FILE_TOO_LARGE' : 'REQUEST_FAILED';
      message =
        status === 413
          ? 'The request exceeds the configured size limit. Local files are unaffected.'
          : 'Invalid request';
    }
    if (status === 500)
      console.error('API request failed:', error instanceof Error ? error.name : 'unknown');
    if (_req.path.startsWith('/preview/')) {
      res.setHeader('Cache-Control', 'no-store');
      res
        .status(status)
        .type('html')
        .send(
          '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Private preview unavailable</title><h1>Private preview unavailable</h1><p>Use the account and browser that opened this preview. The link does not share a website.</p><p><a href="/signin">Sign in</a> · <a href="/dashboard">Dashboard</a></p></html>',
        );
    } else res.status(status).json({ error: { code, message } });
  });
  return app;
}
