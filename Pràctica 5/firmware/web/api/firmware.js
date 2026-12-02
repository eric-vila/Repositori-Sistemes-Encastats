import { put, head } from '@vercel/blob';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const config = {
  api: {
    bodyParser: false,
  },
};

const BLOB_KEY = 'firmware/latest.bin';
const META_KEY = 'firmware/latest.json';

function send(res, status, body, headers = {}) {
  res.status(status);
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  if (body === undefined) return res.end();
  return res.end(body);
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function getMeta() {
  try {
    const info = await head(META_KEY);
    // Meta stored as blob; fetch it
    const r = await fetch(info.url, { cache: 'no-store' });
    if (r.ok) return await r.json();
  } catch (_) {}
  return null;
}

async function saveMeta(meta) {
  await put(META_KEY, JSON.stringify(meta), {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
    cacheControlMaxAge: 0,
  });
}

async function getFirmwareFromBlob() {
  try {
    const info = await head(BLOB_KEY);
    return info;
  } catch (_) {
    return null;
  }
}

async function getBundledFirmware() {
  // Fallback: bundled static file in deployment
  const candidates = [
    path.join(process.cwd(), 'Practica_5.ino.bin'),
    path.join(process.cwd(), 'firmware.bin'),
  ];
  for (const p of candidates) {
    try {
      const buf = fs.readFileSync(p);
      return { buf, name: path.basename(p) };
    } catch (_) {}
  }
  return null;
}

export default async function handler(req, res) {
  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,x-firmware-version,x-esp32-version');
  res.setHeader('Access-Control-Expose-Headers', 'x-version,x-firmware-name');

  if (req.method === 'OPTIONS') return send(res, 200);

  const hasBlob = !!process.env.BLOB_READ_WRITE_TOKEN;

  try {
    if (req.method === 'GET') {
      const meta = hasBlob ? await getMeta() : null;
      const clientVersion = (req.headers['x-esp32-version'] || '').toString();
      const clientMd5 = (req.headers['x-esp32-sketch-md5'] || '').toString();

      const sendBin = (buf, filename, version, md5) => {
        // Evita bucle d'actualització: si el MD5 del binari és el mateix, 304
        if (clientMd5 && md5 && clientMd5 === md5) {
          return send(res, 304, undefined, {
            'x-version': version,
            'x-MD5': md5,
            'Cache-Control': 'no-store, no-cache, must-revalidate',
          });
        }
        // Si no hi ha MD5, fem fallback per versió
        if (!clientMd5 && clientVersion && version && clientVersion === version) {
          return send(res, 304, undefined, {
            'x-version': version,
            'x-MD5': md5 || '',
            'Cache-Control': 'no-store, no-cache, must-revalidate',
          });
        }
        return send(res, 200, buf, {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          'x-version': version,
          'x-MD5': md5 || '',
          'x-firmware-name': filename,
        });
      };

      if (hasBlob) {
        const info = await getFirmwareFromBlob();
        if (info) {
          const r = await fetch(info.url, { cache: 'no-store' });
          if (!r.ok) return send(res, 502, 'Error llegint firmware del Blob');
          const buf = Buffer.from(await r.arrayBuffer());
          const md5 = crypto.createHash('md5').update(buf).digest('hex');
          const version = meta?.version || md5;
          return sendBin(buf, meta?.filename || 'firmware.bin', version, md5);
        }
      }

      const bundled = await getBundledFirmware();
      if (bundled) {
        const md5 = crypto.createHash('md5').update(bundled.buf).digest('hex');
        const version = meta?.version || 'bundled-' + md5.slice(0, 8);
        return sendBin(bundled.buf, bundled.name, version, md5);
      }

      return send(res, 404, 'No hi ha cap firmware disponible');
    }

    if (req.method === 'POST') {
      if (!hasBlob) {
        return send(res, 503, JSON.stringify({
          error: 'BLOB_READ_WRITE_TOKEN no configurat. Configura Vercel Blob Storage al projecte.'
        }), { 'Content-Type': 'application/json' });
      }

      const body = await readRawBody(req);
      if (!body || body.length === 0) {
        return send(res, 400, JSON.stringify({ error: 'Fitxer buit' }), { 'Content-Type': 'application/json' });
      }

      const filename = (req.headers['x-firmware-name'] || 'firmware.bin').toString().replace(/[^a-zA-Z0-9._-]/g, '_');
      const version = (req.headers['x-firmware-version'] || `v-${Date.now()}`).toString();
      const md5 = crypto.createHash('md5').update(body).digest('hex');

      await put(BLOB_KEY, body, {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/octet-stream',
        cacheControlMaxAge: 0,
      });

      const meta = {
        filename,
        version,
        md5,
        size: body.length,
        uploadedAt: new Date().toISOString(),
      };
      await saveMeta(meta);

      return send(res, 200, JSON.stringify({ ok: true, ...meta }), {
        'Content-Type': 'application/json',
      });
    }

    return send(res, 405, 'Method not allowed');
  } catch (err) {
    console.error(err);
    return send(res, 500, JSON.stringify({ error: err.message || 'Error intern' }), {
      'Content-Type': 'application/json',
    });
  }
}
