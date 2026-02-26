'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles, Download, Play, Trash2, Activity, Image as ImageIcon,
  Upload, Wand2, ZoomIn, ZoomOut, Maximize2, X, RefreshCw, FileImage, FileCode
} from 'lucide-react';

// Art style configurations from FOUNDRY_COMPLETE_GUIDE.md
const ART_STYLES = [
  { id: 'stippling', name: 'Stippling', desc: 'Dot density patterns', best: 'Pointillism, organic' },
  { id: 'crosshatch', name: 'Cross-Hatching', desc: 'Line density shading', best: 'Etching, technical' },
  { id: 'woodcut', name: 'Woodcut', desc: 'Bold organic shapes', best: 'Posters, bold art' },
  { id: 'copperplate', name: 'Copperplate', desc: 'Precision line work', best: 'Currency, formal' },
  { id: 'mezzotint', name: 'Mezzotint', desc: 'Dithered grain texture', best: 'Moody, textured' },
  { id: 'technical', name: 'Technical Sketch', desc: 'Uniform crisp lines', best: 'Blueprints, schematics' },
  { id: 'minimalist', name: 'Minimalist Logo', desc: 'Thick strokes, solid fills', best: 'Logos, CNC-ready' },
  { id: 'obsidian', name: 'Etched Obsidian', desc: 'White on black (inverted)', best: 'Dark aesthetic' },
] as const;

// Gemini 3.0 Pro supported aspect ratios (all 10)
const ASPECT_RATIOS = [
  { id: '1:1', name: 'Square' },
  { id: '3:2', name: 'Photo' },
  { id: '2:3', name: 'Photo Portrait' },
  { id: '4:3', name: 'Standard' },
  { id: '3:4', name: 'Standard Portrait' },
  { id: '4:5', name: 'Social' },
  { id: '5:4', name: 'Social Wide' },
  { id: '16:9', name: 'Widescreen' },
  { id: '9:16', name: 'Tall' },
  { id: '21:9', name: 'Ultrawide' },
] as const;

interface LogEntry {
  message: string;
  type: 'info' | 'success' | 'error';
  time: string;
}

export default function EngraveStudio() {
  const [prompt, setPrompt] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [style, setStyle] = useState('crosshatch');
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [quality, setQuality] = useState('2K');
  const [traceDetail, setTraceDetail] = useState('4K');
  const [enhance, setEnhance] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [svgUrl, setSvgUrl] = useState<string | null>(null);
  const [pngUrl, setPngUrl] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'svg' | 'png'>('svg');
  const [zoom, setZoom] = useState(1);

  const consoleEnd = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const log = useCallback((message: string, type: LogEntry['type'] = 'info') => {
    setLogs(prev => [...prev, {
      message,
      type,
      time: new Date().toLocaleTimeString('en-GB', { hour12: false })
    }].slice(-100));
  }, []);

  useEffect(() => {
    consoleEnd.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      setFile(f);
      const reader = new FileReader();
      reader.onloadend = () => setPreview(reader.result as string);
      reader.readAsDataURL(f);
    }
  };

  const clearFile = () => {
    setFile(null);
    setPreview(null);
    if (fileInput.current) fileInput.current.value = '';
  };

  const generate = async () => {
    if (!prompt && !file) {
      log('Please provide a prompt or upload an image', 'error');
      return;
    }

    setProcessing(true);
    setSvgUrl(null);
    setPngUrl(null);
    setLogs([]);
    log('Initializing engraving pipeline...');

    try {
      const formData = new FormData();
      formData.append('prompt', prompt);
      formData.append('style', style);
      formData.append('aspectRatio', aspectRatio);
      formData.append('resolution', quality);
      formData.append('traceDetail', traceDetail);
      formData.append('enhancePrompt', enhance.toString());
      if (file) formData.append('image', file);

      const res = await fetch('/api/engrave', { method: 'POST', body: formData });
      if (!res.body) throw new Error('No response stream');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const lines = decoder.decode(value, { stream: true }).split('\n');
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const data = JSON.parse(line);
            log(data.message, data.type);
            if (data.resultUrl) setSvgUrl(data.resultUrl);
            if (data.pngUrl) setPngUrl(data.pngUrl);
          } catch { /* ignore parse errors */ }
        }
      }
    } catch (err) {
      log(err instanceof Error ? err.message : 'Unknown error', 'error');
    } finally {
      setProcessing(false);
    }
  };

  const download = () => {
    const url = viewMode === 'svg' ? svgUrl : pngUrl;
    if (!url) return;
    const ext = viewMode === 'svg' ? 'svg' : 'png';
    const link = document.createElement('a');
    link.href = url;
    link.download = `engraving_${style}_${Date.now()}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const clear = () => {
    setSvgUrl(null);
    setPngUrl(null);
    setFile(null);
    setPreview(null);
    setLogs([]);
    setPrompt('');
    setZoom(1);
  };

  const result = viewMode === 'svg' ? svgUrl : pngUrl;
  const hasResults = svgUrl || pngUrl;

  const currentStyle = ART_STYLES.find(s => s.id === style);

  return (
    <div className="h-screen flex flex-col bg-[#09090b] text-white overflow-hidden">
      {/* Ambient Background */}
      <div className="fixed inset-0 -z-10">
        <div className="absolute inset-0 bg-gradient-to-br from-violet-950/20 via-transparent to-blue-950/20" />
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-violet-600/10 blur-[120px] rounded-full" />
      </div>

      {/* Header */}
      <header className="flex items-center justify-between px-6 py-4 border-b border-white/5 backdrop-blur-sm">
        <div className="flex items-center gap-4">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-500 to-fuchsia-500 flex items-center justify-center shadow-lg shadow-violet-500/30">
            <Sparkles className="text-white" size={22} />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight bg-gradient-to-r from-white to-zinc-400 bg-clip-text text-transparent">
              ENGRAVE STUDIO
            </h1>
            <p className="text-[11px] text-zinc-500 tracking-wide">AI-Powered SVG Generation for Laser Engraving</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* PNG/SVG View Toggle */}
          {hasResults && (
            <div className="flex items-center bg-zinc-900/80 border border-zinc-800 rounded-xl p-1">
              <button
                onClick={() => setViewMode('png')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${viewMode === 'png'
                  ? 'bg-amber-500/20 text-amber-400'
                  : 'text-zinc-500 hover:text-zinc-300'
                  }`}
              >
                <FileImage size={12} />
                PNG
              </button>
              <button
                onClick={() => setViewMode('svg')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${viewMode === 'svg'
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : 'text-zinc-500 hover:text-zinc-300'
                  }`}
              >
                <FileCode size={12} />
                SVG
              </button>
            </div>
          )}

          {/* AI Enhance Toggle */}
          <button
            onClick={() => setEnhance(!enhance)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl border transition-all ${enhance
              ? 'bg-violet-500/20 border-violet-500/50 text-violet-300'
              : 'bg-zinc-900/50 border-zinc-800 text-zinc-500'
              }`}
          >
            <Wand2 size={14} />
            <span className="text-xs font-semibold">AI Enhance</span>
            <div className={`w-8 h-4 rounded-full relative transition-colors ${enhance ? 'bg-violet-500' : 'bg-zinc-700'}`}>
              <div className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${enhance ? 'left-4' : 'left-0.5'}`} />
            </div>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Panel */}
        <aside className="w-[380px] border-r border-white/5 flex flex-col">
          <div className="flex-1 overflow-y-auto p-5 space-y-5">

            {/* Prompt */}
            <section className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                Describe Your Design
              </label>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="A majestic lion portrait with flowing mane..."
                className="w-full h-24 bg-zinc-900/60 border border-zinc-800/80 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/40 focus:border-violet-500/40 transition-all resize-none placeholder:text-zinc-600"
              />
            </section>

            {/* Image Upload */}
            <section className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                Reference Image <span className="text-zinc-700">(optional)</span>
              </label>
              {preview ? (
                <div className="relative h-32 rounded-xl overflow-hidden border border-zinc-800 bg-zinc-900/50">
                  <img src={preview} alt="Preview" className="w-full h-full object-contain" />
                  <button
                    onClick={clearFile}
                    className="absolute top-2 right-2 p-1.5 bg-red-500/90 hover:bg-red-500 rounded-lg transition-colors"
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center h-24 border border-dashed border-zinc-800 hover:border-violet-500/50 rounded-xl cursor-pointer bg-zinc-900/30 transition-all group">
                  <Upload size={20} className="text-zinc-600 group-hover:text-violet-400 transition-colors mb-1" />
                  <span className="text-xs text-zinc-500 group-hover:text-zinc-300">Drop or click to upload</span>
                  <input ref={fileInput} type="file" className="hidden" accept="image/*" onChange={handleFile} />
                </label>
              )}
            </section>

            {/* Art Style */}
            <section className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                Art Style
              </label>
              <div className="grid grid-cols-2 gap-2">
                {ART_STYLES.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setStyle(s.id)}
                    className={`p-3 rounded-xl text-left border transition-all ${style === s.id
                      ? 'bg-violet-500/15 border-violet-500/60 shadow-lg shadow-violet-500/10'
                      : 'bg-zinc-900/40 border-zinc-800/60 hover:border-zinc-700'
                      }`}
                  >
                    <div className={`text-xs font-bold mb-0.5 ${style === s.id ? 'text-violet-300' : 'text-zinc-300'}`}>
                      {s.name}
                    </div>
                    <div className="text-[10px] text-zinc-500">{s.desc}</div>
                  </button>
                ))}
              </div>
            </section>

            {/* Aspect Ratio */}
            <section className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                Aspect Ratio
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {ASPECT_RATIOS.map((ar) => (
                  <button
                    key={ar.id}
                    onClick={() => setAspectRatio(ar.id)}
                    className={`p-2 rounded-xl text-center border transition-all ${aspectRatio === ar.id
                      ? 'bg-violet-500/15 border-violet-500/60'
                      : 'bg-zinc-900/40 border-zinc-800/60 hover:border-zinc-700'
                      }`}
                  >
                    <div className={`text-[11px] font-bold ${aspectRatio === ar.id ? 'text-violet-300' : 'text-zinc-400'}`}>
                      {ar.id}
                    </div>
                    <div className={`text-[8px] ${aspectRatio === ar.id ? 'text-violet-400' : 'text-zinc-600'}`}>
                      {ar.name}
                    </div>
                  </button>
                ))}
              </div>
            </section>



            {/* Generation Quality */}
            <section className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                Generation Quality (Nano Banana)
              </label>
              <div className="grid grid-cols-3 gap-2">
                {['1K', '2K', '4K'].map((q) => (
                  <button
                    key={q}
                    onClick={() => setQuality(q)}
                    className={`p-2 rounded-xl text-center border transition-all ${quality === q
                      ? 'bg-violet-500/15 border-violet-500/60 text-violet-300'
                      : 'bg-zinc-900/40 border-zinc-800/60 hover:border-zinc-700 text-zinc-500'
                      }`}
                  >
                    <div className="text-xs font-bold">{q}</div>
                  </button>
                ))}
              </div>
            </section>

            {/* Trace Detail */}
            <section className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                Trace Detail (VTracer)
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {['1K', '2K', '4K', '8K', '16K'].map((d) => (
                  <button
                    key={d}
                    onClick={() => setTraceDetail(d)}
                    className={`p-2 rounded-xl text-center border transition-all ${traceDetail === d
                      ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-300'
                      : 'bg-zinc-900/40 border-zinc-800/60 hover:border-zinc-700 text-zinc-500'
                      }`}
                  >
                    <div className="text-xs font-bold">{d}</div>
                  </button>
                ))}
              </div>
            </section>
          </div>

          {/* Actions */}
          <div className="p-5 border-t border-white/5 space-y-2">
            <button
              disabled={processing || (!prompt && !file)}
              onClick={generate}
              className="w-full py-3.5 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold rounded-xl shadow-xl shadow-violet-500/20 transition-all flex items-center justify-center gap-2"
            >
              {processing ? (
                <>
                  <RefreshCw size={16} className="animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  <Play size={16} fill="currentColor" />
                  Generate Engraving
                </>
              )}
            </button>

            {result && (
              <button
                onClick={download}
                className="w-full py-3 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 font-bold rounded-xl transition-all flex items-center justify-center gap-2"
              >
                <Download size={14} />
                Download SVG
              </button>
            )}

            <button
              onClick={clear}
              className="w-full py-2.5 bg-zinc-900/60 hover:bg-zinc-800 text-zinc-500 hover:text-zinc-300 text-xs font-semibold rounded-xl transition-all flex items-center justify-center gap-2"
            >
              <Trash2 size={12} />
              Clear All
            </button>
          </div>
        </aside>

        {/* Center - Preview */}
        <main className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 relative flex items-center justify-center p-6">
            <AnimatePresence mode="wait">
              {!result && !processing && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="flex flex-col items-center gap-4 text-zinc-600"
                >
                  <div className="w-28 h-28 rounded-3xl border-2 border-dashed border-zinc-800 flex items-center justify-center bg-zinc-900/30">
                    <ImageIcon size={40} className="text-zinc-700" />
                  </div>
                  <div className="text-center">
                    <p className="text-lg font-semibold text-zinc-500 mb-1">Ready to Create</p>
                    <p className="text-sm text-zinc-600">Enter a prompt or upload an image</p>
                  </div>
                </motion.div>
              )}

              {processing && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="flex flex-col items-center gap-5"
                >
                  <div className="relative w-20 h-20">
                    <div className="absolute inset-0 rounded-full border-4 border-violet-500/20 border-t-violet-500 animate-spin" />
                    <div className="absolute inset-2 rounded-full border-4 border-fuchsia-500/20 border-b-fuchsia-500 animate-spin" style={{ animationDirection: 'reverse', animationDuration: '1.5s' }} />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <Sparkles className="text-violet-400 animate-pulse" size={20} />
                    </div>
                  </div>
                  <div className="text-center">
                    <p className="text-lg font-bold text-white mb-1">Creating Engraving</p>
                    <p className="text-sm text-zinc-500">This may take a moment...</p>
                  </div>
                </motion.div>
              )}

              {result && (
                <motion.div
                  key={result + viewMode}
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="w-full h-full flex items-center justify-center p-4 overflow-hidden"
                >
                  <div
                    className="bg-white rounded-2xl shadow-2xl shadow-black/50 overflow-hidden flex items-center justify-center"
                    style={{
                      transform: `scale(${zoom})`,
                      maxWidth: '100%',
                      maxHeight: '100%',
                      width: 'fit-content',
                      height: 'fit-content'
                    }}
                  >
                    {viewMode === 'svg' ? (
                      <object
                        data={result}
                        type="image/svg+xml"
                        className="max-w-full max-h-[calc(100vh-300px)] object-contain"
                      >
                        SVG Preview
                      </object>
                    ) : (
                      <img
                        src={result}
                        alt="PNG Preview"
                        className="max-w-full max-h-[calc(100vh-300px)] object-contain"
                      />
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Zoom Controls */}
            {result && (
              <div className="absolute bottom-4 right-4 flex items-center gap-1.5 bg-zinc-900/90 backdrop-blur-sm rounded-xl p-1.5 border border-zinc-800">
                <button onClick={() => setZoom(Math.max(0.5, zoom - 0.1))} className="p-2 hover:bg-zinc-800 rounded-lg transition-colors">
                  <ZoomOut size={14} />
                </button>
                <span className="text-[10px] font-mono text-zinc-400 w-10 text-center">{Math.round(zoom * 100)}%</span>
                <button onClick={() => setZoom(Math.min(3, zoom + 0.1))} className="p-2 hover:bg-zinc-800 rounded-lg transition-colors">
                  <ZoomIn size={14} />
                </button>
                <div className="w-px h-5 bg-zinc-700" />
                <button onClick={() => window.open(result, '_blank')} className="p-2 hover:bg-zinc-800 rounded-lg transition-colors">
                  <Maximize2 size={14} />
                </button>
              </div>
            )}
          </div>

          {/* Console */}
          <div className="h-44 border-t border-white/5 bg-zinc-950/70 flex flex-col">
            <div className="flex items-center gap-2 px-4 py-2 border-b border-white/5">
              <Activity size={11} className="text-violet-400" />
              <span className="text-[9px] font-bold uppercase tracking-[0.15em] text-zinc-500">Pipeline Console</span>
              {currentStyle && (
                <span className="ml-auto text-[9px] text-zinc-600">
                  Style: <span className="text-violet-400">{currentStyle.name}</span>
                </span>
              )}
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-0.5 font-mono text-[11px]">
              {logs.length === 0 ? (
                <div className="h-full flex items-center justify-center text-zinc-700 text-[10px] uppercase tracking-widest">
                  Awaiting input...
                </div>
              ) : (
                logs.map((l, i) => (
                  <div key={i} className="flex gap-3">
                    <span className="text-zinc-600 shrink-0">{l.time}</span>
                    <span className={
                      l.type === 'error' ? 'text-red-400' :
                        l.type === 'success' ? 'text-emerald-400' :
                          'text-zinc-400'
                    }>
                      {l.message}
                    </span>
                  </div>
                ))
              )}
              <div ref={consoleEnd} />
            </div>
          </div>
        </main>
      </div >
    </div >
  );
}
