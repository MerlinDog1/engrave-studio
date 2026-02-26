import { NextRequest, NextResponse } from 'next/server';
import { isRateLimited } from '@/lib/security';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const MAX_PROMPT_CHARS = 800;

const STYLE_GUIDANCE: Record<string, string> = {
  stippling: 'Focus on texture, light and shadow through dot density. High-contrast monochrome pointillism. Describe tonal gradations.',
  crosshatch: 'Focus on form and volume through intersecting lines. Intricate ink lines of varying density. Traditional etching style.',
  woodcut: 'Focus on bold contrast, thick organic shapes, and sharp negative space. Linocut style, powerful silhouettes.',
  copperplate: 'Focus on highly detailed precision line work. Crisply etched fine lines. Traditional intaglio print aesthetic.',
  mezzotint: 'Focus on tonal transitions using dense dithered grain. Moody, high-contrast, textured ink style.',
  technical: 'Focus on crisp uniform lines, schematic blueprint aesthetic. High detail, no shading.',
  minimalist: 'Focus on thick black strokes, solid fills. Flat vector style, CNC-ready geometric silhouettes.',
  obsidian: 'Focus on fine white lines on pure black background. Dark aesthetic, luminous scratches on dark stone.'
};

function checkApiToken(req: NextRequest) {
  const token = process.env.ENGRAVE_API_TOKEN;
  if (!token) return true;
  const got = req.headers.get('x-api-token') || req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  return got === token;
}

function clientIp(req: NextRequest) {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}

export async function POST(req: NextRequest) {
  try {
    if (!checkApiToken(req)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (await isRateLimited(`${clientIp(req)}:enhance`)) {
      return NextResponse.json({ error: 'Too many requests. Slow down and retry.' }, { status: 429 });
    }

    const payload = await req.json();
    const prompt = String(payload?.prompt || '').trim().slice(0, MAX_PROMPT_CHARS);
    const style = String(payload?.style || 'crosshatch');

    if (!prompt) {
      return NextResponse.json({ error: 'Prompt is required' }, { status: 400 });
    }
    if (!GEMINI_API_KEY) {
      return NextResponse.json({ error: 'API key not configured' }, { status: 500 });
    }

    const styleHint = STYLE_GUIDANCE[style] || 'Focus on clear visual elements suitable for engraving.';

    const systemPrompt = `You are an expert at creating detailed, vivid prompts for AI image generation optimized for laser engraving artwork.

Expand the user's description into a rich, detailed prompt that will produce excellent black and white engraving-style artwork.

Guidelines:
- ${styleHint}
- Always specify "black and white only" and "no gradients, no gray tones"
- Describe specific details that would look good when engraved
- Composition MUST be a flat, 2D scan directly from the front (straight-on view)
- NO perspective, NO tilt, NO isometric, NO mockup style, NO camera angles
- Ensure the output works as a binary (black/white only) image

Respond with ONLY the enhanced prompt, no explanations.`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `Enhance this prompt for ${style} engraving style: "${prompt}"` }] }],
          systemInstruction: { parts: [{ text: systemPrompt }] },
          generationConfig: { temperature: 0.7, maxOutputTokens: 500 }
        })
      }
    );

    if (!response.ok) {
      console.error('Gemini API error:', await response.text());
      return NextResponse.json({ error: 'Failed to enhance prompt' }, { status: 500 });
    }

    const data = await response.json();
    const enhancedPrompt = (data.candidates?.[0]?.content?.parts?.[0]?.text || prompt).trim().slice(0, MAX_PROMPT_CHARS);
    return NextResponse.json({ enhancedPrompt });
  } catch (error) {
    console.error('Enhance prompt error:', error);
    return NextResponse.json({ error: 'Prompt enhancement failed' }, { status: 500 });
  }
}
