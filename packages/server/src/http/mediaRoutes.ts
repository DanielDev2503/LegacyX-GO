import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const INTRO_EXTENSIONS = new Set(['.mp4', '.webm', '.ogg']);
export const MUSIC_EXTENSIONS = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac']);

const MEDIA_MIME_TYPES: Record<string, string> = {
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm'
};

export function resolveMediaDir(distPath: string, folder: 'video intro' | 'musica'): string | null {
  const distSubfolder = folder === 'video intro' ? 'intro' : 'musica';
  const candidates = [
    path.resolve(process.cwd(), folder),
    path.resolve(__dirname, `../../../../${folder}`),
    path.resolve(__dirname, `../../../${folder}`),
    path.join(path.resolve(distPath), 'media', distSubfolder)
  ];
  return (
    candidates.find((p) => {
      try {
        return fs.statSync(p).isDirectory();
      } catch {
        return false;
      }
    }) || null
  );
}

export function listMediaEntries(dir: string | null, allowedExts: Set<string>, urlPrefix: string) {
  if (!dir) return [];
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && allowedExts.has(path.extname(entry.name).toLowerCase()))
      .map((entry) => {
        const ext = path.extname(entry.name);
        return {
          name: entry.name,
          title: entry.name.slice(0, entry.name.length - ext.length),
          url: `${urlPrefix}/${encodeURIComponent(entry.name)}`
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
  } catch {
    return [];
  }
}

function pipeMediaStream(stream: fs.ReadStream, res: http.ServerResponse): void {
  stream.on('error', (err) => {
    console.error('[LegacyX-GO Server] Media stream error:', err);
    if (!res.headersSent) {
      if (!res.writableEnded && !res.destroyed) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Internal Server Error');
      }
    } else if (!res.destroyed) {
      res.destroy();
    }
  });

  res.on('close', () => {
    if (!stream.destroyed) {
      stream.destroy();
    }
  });

  stream.pipe(res);
}

export function serveMediaWithRange(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  baseDir: string | null,
  rawName: string
): boolean {
  if (!baseDir) return false;
  let decodedName = '';
  try {
    decodedName = decodeURIComponent(rawName);
  } catch {
    res.writeHead(400);
    res.end('Invalid media path');
    return true;
  }

  const normalizedBase = path.resolve(baseDir);
  const resolvedFile = path.resolve(normalizedBase, decodedName);
  if (resolvedFile === normalizedBase || !resolvedFile.startsWith(normalizedBase + path.sep)) {
    res.writeHead(404);
    res.end('Media not found');
    return true;
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(resolvedFile);
  } catch {
    res.writeHead(404);
    res.end('Media not found');
    return true;
  }
  if (!stat.isFile()) {
    res.writeHead(404);
    res.end('Media not found');
    return true;
  }

  const ext = path.extname(resolvedFile).toLowerCase();
  const contentType = MEDIA_MIME_TYPES[ext] || 'application/octet-stream';
  const fileSize = stat.size;
  const rangeHeader = req.headers.range;

  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
    if (!match) {
      res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
      res.end();
      return true;
    }
    const start = match[1] ? Number.parseInt(match[1], 10) : 0;
    const end = match[2] ? Math.min(Number.parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= fileSize) {
      res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
      res.end();
      return true;
    }

    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(end - start + 1),
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=3600'
    });
    pipeMediaStream(fs.createReadStream(resolvedFile, { start, end }), res);
    return true;
  }

  res.writeHead(200, {
    'Accept-Ranges': 'bytes',
    'Content-Length': String(fileSize),
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=3600'
  });
  pipeMediaStream(fs.createReadStream(resolvedFile), res);
  return true;
}
