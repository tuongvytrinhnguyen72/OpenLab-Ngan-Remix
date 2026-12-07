import 'dotenv/config';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

const DELETED_ASSETS_SRC_PATH = path.join(
  __dirname,
  'src',
  'du-lieu',
  'permanentlyDeletedAssets.json',
);
const DELETED_ASSETS_ROOT_PATH = path.join(
  __dirname,
  '.openlab-deleted-assets.json',
);
const TRASHED_EQUIPMENT_SRC_PATH = path.join(
  __dirname,
  'src',
  'du-lieu',
  'trashedEquipment.json',
);
const TRASHED_EQUIPMENT_ROOT_PATH = path.join(
  __dirname,
  '.openlab-trashed-equipment.json',
);

function readPersistedDeletedAssetIds(): string[] {
  const merged = new Set<string>();
  for (const filePath of [DELETED_ASSETS_SRC_PATH, DELETED_ASSETS_ROOT_PATH]) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const id of parsed) {
            if (typeof id === 'string' && id.trim()) {
              merged.add(id.trim());
            }
          }
        }
      }
    } catch {
      // Ignore parse errors
    }
  }
  return Array.from(merged);
}

function writePersistedDeletedAssetIds(ids: string[]): string[] {
  const unique = Array.from(
    new Set(ids.filter((id): id is string => typeof id === 'string' && id.trim() !== '')),
  );
  const payload = `${JSON.stringify(unique, null, 2)}\n`;
  for (const filePath of [DELETED_ASSETS_SRC_PATH, DELETED_ASSETS_ROOT_PATH]) {
    try {
      fs.writeFileSync(filePath, payload, 'utf-8');
    } catch (err) {
      console.error(`Failed to write deleted assets to ${filePath}:`, err);
    }
  }
  return unique;
}

function readPersistedTrashBin(): unknown[] {
  for (const filePath of [TRASHED_EQUIPMENT_ROOT_PATH, TRASHED_EQUIPMENT_SRC_PATH]) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // Ignore parse errors
    }
  }
  return [];
}

function writePersistedTrashBin(items: unknown[]): unknown[] {
  const sanitized = Array.isArray(items)
    ? items.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as Record<string, unknown>).trashId === 'string' &&
          typeof (item as Record<string, unknown>).assetId === 'string',
      )
    : [];
  const payload = `${JSON.stringify(sanitized, null, 2)}\n`;
  for (const filePath of [TRASHED_EQUIPMENT_SRC_PATH, TRASHED_EQUIPMENT_ROOT_PATH]) {
    try {
      fs.writeFileSync(filePath, payload, 'utf-8');
    } catch (err) {
      console.error(`Failed to write trash bin to ${filePath}:`, err);
    }
  }
  return sanitized;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/catalog/deleted-assets', (_req, res) => {
    res.json({ deletedAssetIds: readPersistedDeletedAssetIds() });
  });

  app.post('/api/catalog/deleted-assets', (req, res) => {
    const body = req.body || {};
    const current = readPersistedDeletedAssetIds();
    const toAdd: string[] = [];
    if (typeof body.assetId === 'string' && body.assetId.trim()) {
      toAdd.push(body.assetId.trim());
    }
    if (Array.isArray(body.assetIds)) {
      for (const id of body.assetIds) {
        if (typeof id === 'string' && id.trim()) {
          toAdd.push(id.trim());
        }
      }
    }
    const updated = writePersistedDeletedAssetIds([...current, ...toAdd]);
    // Also purge permanently deleted assetIds from persisted trash bin so they never linger
    const removedSet = new Set(updated);
    const currentTrash = readPersistedTrashBin();
    const cleanedTrash = currentTrash.filter((item) => {
      const aId =
        item && typeof item === 'object'
          ? (item as Record<string, unknown>).assetId
          : null;
      return typeof aId !== 'string' || !removedSet.has(aId);
    });
    if (cleanedTrash.length !== currentTrash.length) {
      writePersistedTrashBin(cleanedTrash);
    }
    res.json({ deletedAssetIds: updated });
  });

  app.get('/api/catalog/trash-bin', (_req, res) => {
    const permanentlyDeleted = new Set(readPersistedDeletedAssetIds());
    const trashedItems = readPersistedTrashBin().filter((item) => {
      const aId =
        item && typeof item === 'object'
          ? (item as Record<string, unknown>).assetId
          : null;
      return typeof aId === 'string' && !permanentlyDeleted.has(aId);
    });
    res.json({ trashedItems });
  });

  app.put('/api/catalog/trash-bin', (req, res) => {
    const body = req.body || {};
    const permanentlyDeleted = new Set(readPersistedDeletedAssetIds());
    const incoming = Array.isArray(body.trashedItems) ? body.trashedItems : [];
    const filtered = incoming.filter((item: unknown) => {
      const aId =
        item && typeof item === 'object'
          ? (item as Record<string, unknown>).assetId
          : null;
      return typeof aId === 'string' && !permanentlyDeleted.has(aId);
    });
    const updated = writePersistedTrashBin(filtered);
    res.json({ trashedItems: updated });
  });

  // Trả 404 JSON sạch cho bất kỳ /api/* nào chưa định nghĩa, tránh lọt xuống SPA index.html
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use((req, res, next) => {
      if (
        req.path.startsWith('/models/') ||
        req.path.startsWith('/draco/') ||
        req.path.startsWith('/assets/')
      ) {
        res.setHeader('Cache-Control', 'public, max-age=86400');
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    // Nén gzip nhẹ cho các asset tĩnh lớn (JS, CSS, JSON, SVG, WASM, GLB) nếu trình duyệt hỗ trợ
    const { createGzip } = await import('zlib');
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      const acceptEncoding = String(req.headers['accept-encoding'] || '');
      if (!acceptEncoding.includes('gzip') || req.headers.range) {
        next();
        return;
      }
      const urlPath = req.path.toLowerCase();
      const compressibleExt = /\.(js|mjs|css|html|json|svg|wasm|glb|gltf|txt|md)$/i;
      if (!compressibleExt.test(urlPath) && urlPath !== '/') {
        next();
        return;
      }

      const origWriteHead = res.writeHead.bind(res);
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);
      let gzipStream: ReturnType<typeof createGzip> | null = null;
      let bypassed = false;

      const ensureGzip = () => {
        if (gzipStream || bypassed) return;
        const alreadyEncoded = res.getHeader('Content-Encoding');
        if (
          req.method === 'HEAD' ||
          alreadyEncoded ||
          res.statusCode === 204 ||
          res.statusCode === 304
        ) {
          bypassed = true;
          return;
        }
        res.removeHeader('Content-Length');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        gzipStream = createGzip({ level: 6 });
        gzipStream.on('data', (chunk: Buffer) => {
          origWrite(chunk);
        });
        gzipStream.on('end', () => {
          origEnd();
        });
        gzipStream.on('error', () => {
          bypassed = true;
          origEnd();
        });
        req.on('close', () => {
          if (gzipStream && !gzipStream.destroyed) {
            gzipStream.destroy();
          }
        });
      };

      res.writeHead = ((
        statusCode: number,
        statusMessage?: string | Record<string, unknown>,
        headers?: Record<string, unknown>,
      ) => {
        if (
          req.method === 'HEAD' ||
          statusCode === 204 ||
          statusCode === 304 ||
          statusCode >= 400
        ) {
          bypassed = true;
        }
        if (typeof statusMessage === 'object') {
          if (!bypassed) {
            ensureGzip();
          }
          return origWriteHead(statusCode, statusMessage as never);
        }
        if (!bypassed) {
          ensureGzip();
        }
        return origWriteHead(statusCode, statusMessage as never, headers as never);
      }) as typeof res.writeHead;

      res.write = ((chunk: unknown, encoding?: unknown, cb?: unknown) => {
        ensureGzip();
        if (bypassed || !gzipStream) {
          return origWrite(chunk as never, encoding as never, cb as never);
        }
        return gzipStream.write(chunk as never, encoding as never, cb as never);
      }) as typeof res.write;

      res.end = ((chunk?: unknown, encoding?: unknown, cb?: unknown) => {
        if (req.method === 'HEAD') {
          bypassed = true;
        }
        ensureGzip();
        if (bypassed || !gzipStream) {
          return origEnd(chunk as never, encoding as never, cb as never);
        }
        if (typeof chunk === 'function') {
          return gzipStream.end(chunk as never);
        }
        if (chunk !== undefined) {
          gzipStream.write(chunk as never, encoding as never);
        }
        return gzipStream.end(cb as never);
      }) as typeof res.end;

      next();
    });

    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (normalized.endsWith('.glb')) {
            res.setHeader('Content-Type', 'model/gltf-binary');
          } else if (normalized.endsWith('.wasm')) {
            res.setHeader('Content-Type', 'application/wasm');
          }
          if (normalized.endsWith('/index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (normalized.includes('/assets/') && !normalized.includes('/assets/aistudio/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (
            normalized.includes('/models/') ||
            normalized.includes('/draco/') ||
            normalized.includes('/assets/aistudio/')
          ) {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        },
      }),
    );
    app.use((_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OpenLab 3D Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
