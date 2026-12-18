// CAPTIONX AI server: serves the app and turns video speech into word-timed captions.
// Needs Node 18+, an OPENAI_API_KEY, and ffmpeg (installed by npm via ffmpeg-static, or on your PATH).
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
try { // tiny .env loader (platform env vars win)
  for (const l of fs.readFileSync(path.join(dir, '.env'), 'utf8').split('\n')) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(l);
    if (m && !l.trim().startsWith('#') && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
} catch {}
const env = process.env;
const PORT = +env.PORT || 3000;
const rawKey = env.STT_API_KEY || env.GROQ_API_KEY || env.OPENAI_API_KEY || '';
const KEY = rawKey.includes('your-key') ? '' : rawKey;
// Any OpenAI-compatible speech API works. Default: Groq (Whisper large-v3-turbo, word timestamps, free tier).
const BASE = (env.STT_BASE_URL || env.OPENAI_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, '');
const MODEL = env.STT_MODEL || 'whisper-large-v3-turbo';
const MAXSEC = +env.MAX_SECONDS || 120;          // longest video allowed
const DAILY = env.FREE_DAILY_JOBS === undefined ? 5 : +env.FREE_DAILY_JOBS; // auto-captions per visitor per day (0 = unlimited)
const ADS = /^ca-pub-\d+$/.test(env.ADSENSE_CLIENT || '') ? { client: env.ADSENSE_CLIENT, slot: /^\d+$/.test(env.ADSENSE_SLOT || '') ? env.ADSENSE_SLOT : '' } : null;
const ACCESS = env.ACCESS_CODE || '';
const MAXB = (+env.MAX_UPLOAD_MB || 200) * 1048576;
let FFMPEG = 'ffmpeg';
try { FFMPEG = (await import('ffmpeg-static')).default || 'ffmpeg'; } catch {}

const fail = (status, error) => Object.assign(new Error(error), { status });
const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
const ipOf = req => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress;
const daily = new Map();
const quota = ip => {
  if (!DAILY) return;
  const day = new Date().toISOString().slice(0, 10), e = daily.get(ip);
  if (!e || e.day !== day) { daily.set(ip, { day, n: 1 }); return; }
  if (e.n >= DAILY) throw fail(429, 'Daily free limit reached (' + DAILY + ' videos). Please come back tomorrow.');
  e.n++;
};
const hits = new Map();
const limited = ip => { const n = Date.now(), a = (hits.get(ip) || []).filter(t => n - t < 60000); a.push(n); hits.set(ip, a); return a.length > 10; };

function extractAudio(inp, out) {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, ['-y', '-i', inp, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', out]);
    let err = '';
    p.stderr.on('data', d => (err += d));
    p.on('error', () => reject(fail(500, 'ffmpeg is not installed on the server.')));
    p.on('close', code => {
      if (code === 0) return resolve();
      if (/does not contain any stream|Stream map|matches no streams/i.test(err)) return reject(fail(400, 'This video has no audio track, so there is nothing to caption.'));
      reject(fail(400, 'Could not read this video file.'));
    });
  });
}

async function transcribe(req, res, url) {
  if (!KEY) throw fail(503, 'The server has no OPENAI_API_KEY set.');
  if (limited(ipOf(req))) throw fail(429, 'Too many requests. Wait a minute and try again.');
  if (ACCESS) {
    const a = Buffer.from(String(req.headers['x-access-code'] || '')), b = Buffer.from(ACCESS);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw fail(401, 'Wrong or missing access code.');
  }
  if ((+req.headers['content-length'] || 0) > MAXB) throw fail(413, 'File too large (max ' + MAXB / 1048576 + ' MB).');
  const ext = (url.searchParams.get('ext') || '').toLowerCase();
  if (!['mp4', 'mov', 'webm'].includes(ext)) throw fail(400, 'Use an MP4, MOV or WEBM file.');
  const lang = url.searchParams.get('lang') || '';
  if (lang && !/^[a-z]{2,3}$/.test(lang)) throw fail(400, 'Bad language code.');
  const hinglish = url.searchParams.get('hinglish') === '1';
  const id = crypto.randomUUID(), inp = path.join(os.tmpdir(), `cx-${id}.${ext}`), out = path.join(os.tmpdir(), `cx-${id}.mp3`);
  try {
    let n = 0;
    const cap = new Transform({ transform(c, _e, cb) { n += c.length; n > MAXB ? cb(fail(413, 'File too large.')) : cb(null, c); } });
    await pipeline(req, cap, fs.createWriteStream(inp));
    await extractAudio(inp, out);
    const buf = await fsp.readFile(out);
    if (buf.length > 24 * 1048576) throw fail(400, 'Video is too long.');
    if (buf.length * 8 / 48000 > MAXSEC + 3) throw fail(400, 'Free auto captions work for videos up to ' + MAXSEC + ' seconds. Use a shorter clip.');
    quota(ipOf(req));
    const fd = new FormData();
    fd.append('file', new Blob([buf], { type: 'audio/mpeg' }), 'audio.mp3');
    fd.append('model', MODEL);
    fd.append('response_format', 'verbose_json');
    fd.append('timestamp_granularities[]', 'word');
    if (lang) fd.append('language', lang);
    if (hinglish) fd.append('prompt', 'Namaste doston, aaj hum baat karenge. Aap kaise ho? Main theek hoon, bahut accha.');
    const r = await fetch(BASE + '/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + KEY }, body: fd }).catch(() => { throw fail(502, 'Could not reach the speech service.'); });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw fail(502, 'Speech service error: ' + ((j.error && j.error.message) || r.status));
    let words = (j.words || []).map(x => ({ w: String(x.word).trim(), start: x.start, end: x.end })).filter(x => x.w);
    if (!words.length && j.segments) { // fallback: spread each segment's words evenly
      for (const s of j.segments) {
        const ws = String(s.text).trim().split(/\s+/).filter(Boolean), d = (s.end - s.start) / (ws.length || 1);
        ws.forEach((w, k) => words.push({ w, start: s.start + k * d, end: s.start + (k + 1) * d }));
      }
    }
    send(res, 200, { language: j.language || '', duration: j.duration || 0, words });
  } finally {
    fsp.rm(inp, { force: true }); fsp.rm(out, { force: true });
  }
}

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.ico': 'image/x-icon' };
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/api/health') return send(res, 200, { ok: !!KEY, code: !!ACCESS, ads: ADS, max: MAXSEC, daily: DAILY });
    if (url.pathname === '/api/transcribe' && req.method === 'POST') return await transcribe(req, res, url);
    if (url.pathname === '/ads.txt') {
      if (!ADS) throw fail(404, 'Not found.');
      res.writeHead(200, { 'content-type': 'text/plain' });
      return res.end('google.com, ' + ADS.client.replace(/^ca-/, '') + ', DIRECT, f08c47fec0942fa0\n');
    }
    if (req.method !== 'GET') throw fail(405, 'Not allowed.');
    const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const file = path.join(dir, 'public', path.normalize(rel));
    if (!file.startsWith(path.join(dir, 'public') + path.sep)) throw fail(403, 'Forbidden.');
    const st = await fsp.stat(file).catch(() => null);
    if (!st || !st.isFile()) throw fail(404, 'Not found.');
    const ext = path.extname(file), head = { 'content-type': types[ext] || 'application/octet-stream', 'accept-ranges': 'bytes' };
    if (ext === '.json') head['cache-control'] = 'no-cache';
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    let start = 0, end = st.size - 1, code = 200;
    if (m && (m[1] || m[2])) {   // Range support (Safari needs it for video)
      if (m[1]) { start = +m[1]; if (m[2]) end = Math.min(+m[2], end); } else { start = Math.max(0, st.size - +m[2]); }
      if (start > end) { res.writeHead(416, { 'content-range': 'bytes */' + st.size }); return res.end(); }
      code = 206; head['content-range'] = `bytes ${start}-${end}/${st.size}`;
    }
    head['content-length'] = end - start + 1;
    res.writeHead(code, head);
    fs.createReadStream(file, { start, end }).on('error', () => res.end()).pipe(res);
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong on the server.' });
    else res.end();
  }
}).listen(PORT, () => console.log(`CAPTIONX AI running at http://localhost:${PORT}  (speech key ${KEY ? 'found' : 'MISSING: set STT_API_KEY in .env'})`));
