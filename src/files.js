import fs from 'node:fs';
import path from 'node:path';

export const ALLOWED_EXTENSIONS = new Set(['.pdf', '.doc', '.docx', '.png', '.jpg', '.jpeg', '.txt', '.md']);
export const MAX_WEB_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_TELEGRAM_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_UPLOADS_BYTES = (Number(process.env.MAX_UPLOADS_MB) || 1024) * 1024 * 1024;

/**
 * Исправляет "кракозябры" вида Ð›Ð  (UTF-8 байты, прочитанные как Latin-1 в multer/busboy)
 * и приводит имя файла к Unicode NFC (важно для совместимости Windows, Linux, macOS, iOS и Android).
 */
export function fixFilenameEncoding(name) {
  let str = String(name ?? '');
  if (/[ÐÑ][\x80-\xbf]|Ã[\x80-\xbf]|Ð[†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ¡¢£¤¥¦§¨©ª«¬®¯°±²³´µ¶·¸¹º»¼½¾¿]/.test(str)) {
    try {
      const decoded = Buffer.from(str, 'latin1').toString('utf8');
      if (!decoded.includes('\uFFFD') && /[А-Яа-яЁё]/.test(decoded)) {
        str = decoded;
      }
    } catch {
      // оставляем исходную строку
    }
  }
  return str.normalize('NFC');
}

export function sanitizeOriginalName(name) {
  const fixed = fixFilenameEncoding(name);
  const base = path.basename(fixed).replace(/[\x00-\x1f\x7f"\\/:*?<>|]/g, '').trim();
  return (base || 'file').slice(0, 180);
}

export function validateFileSignature(filePath, ext) {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(512);
  let bytesRead = 0;
  try {
    bytesRead = fs.readSync(fd, buf, 0, 512, 0);
  } finally {
    fs.closeSync(fd);
  }
  const head = buf.subarray(0, bytesRead);
  if (!bytesRead) return false;
  if (ext === '.pdf') return head.subarray(0, 5).toString('ascii') === '%PDF-';
  if (ext === '.png') {
    return head.length >= 8 &&
      head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47 &&
      head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a;
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  }
  if (ext === '.docx') {
    return head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b &&
      (head[2] === 0x03 || head[2] === 0x05 || head[2] === 0x07);
  }
  if (ext === '.doc') {
    return head.length >= 8 && head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0;
  }
  if (ext === '.txt' || ext === '.md') {
    return !head.includes(0x00);
  }
  return false;
}

export function isPathInsideDir(dir, targetPath) {
  const resolvedDir = path.resolve(dir);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget.startsWith(resolvedDir + path.sep);
}

export function getUploadsUsage(dir) {
  let bytes = 0;
  let files = 0;
  try {
    for (const name of fs.readdirSync(dir)) {
      if (name === '.gitkeep') continue;
      try {
        const st = fs.statSync(path.join(dir, name));
        if (st.isFile()) {
          bytes += st.size;
          files++;
        }
      } catch {}
    }
  } catch {}
  return {
    bytes,
    files,
    limitBytes: MAX_UPLOADS_BYTES,
    percent: MAX_UPLOADS_BYTES > 0 ? Math.min(100, Math.round((bytes / MAX_UPLOADS_BYTES) * 100)) : 0
  };
}
