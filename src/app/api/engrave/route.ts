import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs/promises';
import { existsSync } from 'fs';
import { v4 as uuidv4 } from 'uuid';

const ART_STYLES = [
  'stippling', 'crosshatch', 'woodcut', 'copperplate',
  'mezzotint', 'technical', 'minimalist', 'obsidian'
] as const;

type ArtStyle = typeof ART_STYLES[number];

const ALLOWED_ASPECTS = new Set(['1:1', '3:2', '2:3', '4:3', '3:4', '4:5', '5:4', '16:9', '9:16', '21:9']);
const ALLOWED_RES = new Set(['1K', '2K', '4K', '8K', '16K']);
const MAX_PROMPT_CHARS = 800;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

// best-effort in-memory per-IP throttling
const reqBucket = new Map<string, number[]>();
const WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 8;

const STYLE_PROMPTS: Record<ArtStyle, string> = {
  stippling: `Binary black and white stippling illustration of [SUBJECT]. High-contrast monochrome pointillism. Composed entirely of large, distinct, pure black dots on a pristine white background. Zero grayscale, no shading, no gradients. Threshold effect, digital ink.`,
  crosshatch: `Intricate cross-hatched ink illustration of [SUBJECT]. Pure black lines of varying density to create depth. No gray tones, no halftones, no soft shading. Binary black and white only. Traditional etching style, crisply defined fine linework.`,
  woodcut: `Bold black and white woodcut print of [SUBJECT]. High contrast monochrome with thick, organic black shapes and sharp white negative space. Minimalist aesthetic, no fine textures, no gray. Traditional linocut style, powerful silhouette.`,
  copperplate: `Classic copperplate engraving of [SUBJECT]. Highly detailed precision line work. Pure black ink on a stark white background. No gray, no halftones, no paper texture. Crisply etched fine lines, traditional intaglio print aesthetic.`,
  mezzotint: `Binary black and white mezzotint illustration of [SUBJECT]. Tonal transitions and depth created using dense dithered grain and high-frequency textures. No grayscale pixels. Moody, high-contrast, textured ink style.`,
  technical: `Technical draftsman-style line drawing of [SUBJECT]. Crisp, uniform black lines on a white background. No graphite shading, no smudging, no gray. Pure line art, schematic blueprint aesthetic, high detail, binary black and white.`,
  minimalist: `Minimalist geometric logo of [SUBJECT]. Thick black strokes, solid black fills, pure white background. Flat vector style, 2D only. No shadows, no gradients, no gray. High contrast, CNC-ready silhouette.`,
  obsidian: `Etched obsidian art: fine white crystalline lines on a pure black background of [SUBJECT]. High-detail engraving, luminous white scratches on dark stone. Dark aesthetic, binary black and white (inverted). No gray, no glow.`
};

function clientIp(req: NextRequest) {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}

function isRateLimited(ip: string) {
  const now = Date.now();
  const arr = (reqBucket.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (arr.length >= MAX_REQ_PER_WINDOW) return true;
  arr.push(now);
  reqBucket.set(ip, arr);
  return false;
}

function checkApiToken(req: NextRequest) {
  const token = process.env.ENGRAVE_API_TOKEN;
  if (!token) return true; // optional hardening switch
  const got = req.headers.get('x-api-token') || req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  return got === token;
}

async function cleanupOldTempFiles(tempDir: string, maxAgeMs = 24 * 60 * 60 * 1000) {
  try {
    const now = Date.now();
    const files = await fs.readdir(tempDir);
    await Promise.all(files.map(async (name) => {
      const fp = path.join(tempDir, name);
      const st = await fs.stat(fp);
      if (now - st.mtimeMs > maxAgeMs) {
        await fs.unlink(fp).catch(() => {});
      }
    }));
  } catch {
    // non-fatal
  }
}

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  if (!checkApiToken(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const ip = clientIp(req);
  if (isRateLimited(ip)) {
    return NextResponse.json({ error: 'Too many requests. Slow down and retry.' }, { status: 429 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      const send = (message: string, type = 'info', data?: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(JSON.stringify({ message, type, ...data }) + '\n'));
      };

      try {
        const formData = await req.formData();
        const promptRaw = (formData.get('prompt') as string) || '';
        const prompt = promptRaw.trim().slice(0, MAX_PROMPT_CHARS);
        const imageFile = formData.get('image') as File | null;
        const style = (formData.get('style') as ArtStyle) || 'crosshatch';
        const aspectRatio = (formData.get('aspectRatio') as string) || '1:1';
        const resolution = (formData.get('resolution') as string) || '2K';
        const traceDetail = (formData.get('traceDetail') as string) || '4K';
        const enhancePrompt = formData.get('enhancePrompt') === 'true';

        if (!prompt && !imageFile) {
          send('Please provide a prompt or upload an image', 'error');
          controller.close();
          return;
        }
        if (!ART_STYLES.includes(style)) {
          send(`Invalid style. Choose from: ${ART_STYLES.join(', ')}`, 'error');
          controller.close();
          return;
        }
        if (!ALLOWED_ASPECTS.has(aspectRatio)) {
          send('Invalid aspect ratio', 'error');
          controller.close();
          return;
        }
        if (!ALLOWED_RES.has(resolution) || !ALLOWED_RES.has(traceDetail)) {
          send('Invalid resolution value', 'error');
          controller.close();
          return;
        }

        if (imageFile) {
          if (!imageFile.type.startsWith('image/')) {
            send('Uploaded file must be an image', 'error');
            controller.close();
            return;
          }
          if (imageFile.size > MAX_IMAGE_BYTES) {
            send('Image too large (max 12MB)', 'error');
            controller.close();
            return;
          }
        }

        const projectRoot = process.cwd();
        const scriptsDir = path.join(projectRoot, 'public', 'scripts');
        const tempDir = path.join(projectRoot, 'public', 'temp');
        if (!existsSync(tempDir)) await fs.mkdir(tempDir, { recursive: true });
        await cleanupOldTempFiles(tempDir);

        const id = uuidv4();
        const inputPath = path.join(tempDir, `input_${id}.png`);
        const genPath = path.join(tempDir, `gen_${id}.png`);
        const svgPath = path.join(tempDir, `engrave_${id}.svg`);

        send(`Starting ${style} engraving (${aspectRatio})...`);

        if (imageFile) {
          send('Processing uploaded image...');
          const buffer = Buffer.from(await imageFile.arrayBuffer());
          await fs.writeFile(inputPath, buffer);
        }

        let userPrompt = prompt || 'this image faithfully transformed';

        if (enhancePrompt && prompt) {
          send('Enhancing prompt with AI...');
          try {
            const baseUrl = req.nextUrl.origin;
            const res = await fetch(`${baseUrl}/api/enhance-prompt`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ prompt, style })
            });
            if (res.ok) {
              const data = await res.json();
              userPrompt = (data.enhancedPrompt || prompt).slice(0, MAX_PROMPT_CHARS);
              send('Prompt enhanced', 'success');
            }
          } catch {
            send('Prompt enhancement skipped');
          }
        }

        const fullPrompt = STYLE_PROMPTS[style].replace('[SUBJECT]', userPrompt);
        const inputForGen = imageFile ? inputPath : null;
        const genResolution = ['8K', '16K'].includes(resolution) ? '4K' : resolution;

        send(`Generating artwork with Nano Banana (${genResolution})...`);
        const genArgs = [
          '--prompt', fullPrompt,
          '--filename', genPath,
          '--aspect-ratio', aspectRatio,
          '--resolution', genResolution
        ];
        if (inputForGen) genArgs.push('--input-image', inputForGen);

        await runPythonWithLogs(scriptsDir, 'generate_image.py', genArgs, send);
        send('Image generated', 'success');

        const upscaledPath = path.join(tempDir, `upscaled_${id}.png`);
        const replicateKey = process.env.REPLICATE_API_KEY;

        if (replicateKey) {
          send('Upscaling with Clarity Upscaler (2x)...');
          const upscaleArgs = [
            '--input', genPath,
            '--output', upscaledPath,
            '--scale', '2',
            '--api-key', replicateKey
          ];
          try {
            await runPythonWithLogs(scriptsDir, 'upscale_image.py', upscaleArgs, send);
            send('Upscale complete', 'success');
          } catch {
            send('Upscale failed, using original image', 'error');
            await fs.copyFile(genPath, upscaledPath);
          }
        } else {
          send('Skipping upscale (no API key)', 'info');
          await fs.copyFile(genPath, upscaledPath);
        }

        send(`Applying ${style} processing (V8 Pro) with ${traceDetail} detail...`);
        await runPythonWithLogs(scriptsDir, 'engrave_styles.py', [upscaledPath, svgPath, style, traceDetail], send);
        send('Vectorization complete', 'success');

        for (const f of [inputPath, upscaledPath]) {
          if (existsSync(f)) await fs.unlink(f).catch(() => {});
        }

        send('Engraving complete!', 'success', {
          resultUrl: `/temp/engrave_${id}.svg`,
          pngUrl: `/temp/gen_${id}.png`
        });
        controller.close();
      } catch (error) {
        console.error('Engrave route failure:', error);
        send('Pipeline failed. Please retry with a smaller image or simpler prompt.', 'error');
        controller.close();
      }
    }
  });

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

async function runPythonWithLogs(
  scriptsDir: string,
  script: string,
  args: string[],
  log: (msg: string, type?: string) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('py', [path.join(scriptsDir, script), ...args]);

    proc.stdout.on('data', (data) => {
      const lines = data.toString().split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.includes('MEDIA:')) log(trimmed);
      }
    });

    proc.stderr.on('data', (data) => console.error(`[${script}] ${data}`));
    proc.on('close', (code) => code === 0 ? resolve() : reject(new Error(`${script} failed`)));
    proc.on('error', reject);
  });
}
