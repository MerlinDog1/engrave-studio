import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';
import { getStorageRoot } from '@/lib/storage';
import { resolveSafePath, verifyDownloadToken } from '@/lib/security';

const MIME_BY_EXT: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get('token');
    if (!token) {
      return NextResponse.json({ error: 'Missing token' }, { status: 400 });
    }

    const payload = verifyDownloadToken(token);
    const storageRoot = getStorageRoot();
    const fullPath = resolveSafePath(storageRoot, payload.p);
    const stat = await fs.stat(fullPath);
    if (!stat.isFile()) {
      return NextResponse.json({ error: 'File not found' }, { status: 404 });
    }

    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';
    const body = await fs.readFile(fullPath);

    return new NextResponse(body, {
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(stat.size),
        'Cache-Control': 'private, no-store, max-age=0',
        'Content-Disposition': `inline; filename="${path.basename(fullPath)}"`,
        'X-Content-Type-Options': 'nosniff'
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid token';
    const status = /expired|signature|Malformed|Invalid token/i.test(message) ? 401 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
