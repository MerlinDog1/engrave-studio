import path from 'path';
import fs from 'fs/promises';
import { existsSync } from 'fs';

const DEFAULT_STORAGE_DIR = '.runtime-temp/engrave';

export function getStorageRoot() {
  const configured = process.env.ENGRAVE_STORAGE_DIR?.trim();
  if (!configured) return path.join(process.cwd(), DEFAULT_STORAGE_DIR);
  return path.isAbsolute(configured) ? configured : path.join(process.cwd(), configured);
}

export async function ensureStorageDir() {
  const storageRoot = getStorageRoot();
  if (!existsSync(storageRoot)) {
    await fs.mkdir(storageRoot, { recursive: true });
  }
  return storageRoot;
}

export async function cleanupOldFiles(rootDir: string, maxAgeMs = 24 * 60 * 60 * 1000) {
  try {
    const now = Date.now();
    const files = await fs.readdir(rootDir);
    await Promise.all(files.map(async (name) => {
      const fp = path.join(rootDir, name);
      const st = await fs.stat(fp);
      if (st.isFile() && now - st.mtimeMs > maxAgeMs) {
        await fs.unlink(fp).catch(() => {});
      }
    }));
  } catch {
    // best effort
  }
}
