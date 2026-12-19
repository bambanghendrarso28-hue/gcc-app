import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  name: string;
}

const MAX_BODY_CHARS = 32_000;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 12;

let firebaseCertCache: { certs: Record<string, string>; expiresAt: number } = { certs: {}, expiresAt: 0 };
let cachedProjectId: string | null = null;
const rateBuckets = new Map<string, number[]>();

export function applySecurityHeaders(res: any) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
}

function getFirebaseProjectId(): string {
  const fromEnv = process.env.FIREBASE_PROJECT_ID?.trim();
  if (fromEnv) return fromEnv;
  if (cachedProjectId !== null) return cachedProjectId;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    cachedProjectId = String(parsed?.projectId || '');
  } catch {
    cachedProjectId = '';
  }
  return cachedProjectId;
}

async function fetchGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  if (Date.now() < firebaseCertCache.expiresAt && Object.keys(firebaseCertCache.certs).length > 0) {
    return firebaseCertCache.certs;
  }
  const resp = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
  if (!resp.ok) return firebaseCertCache.certs;
  const certs = (await resp.json()) as Record<string, string>;
  const cc = resp.headers.get('cache-control') || '';
  const match = cc.match(/max-age=(\d+)/);
  const ttlMs = match ? Math.min(3600, Number(match[1])) * 1000 : 1800_000;
  firebaseCertCache = { certs, expiresAt: Date.now() + ttlMs };
  return certs;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser | null> {
  const projectId = getFirebaseProjectId();
  if (!projectId) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    if (header?.alg !== 'RS256' || typeof header?.kid !== 'string') return null;

    const certs = await fetchGoogleSecureTokenCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    if (!verifier.verify(cert, Buffer.from(parts[2], 'base64url'))) return null;

    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (payload.email_verified !== true) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec || payload.exp > nowSec + 86400) return null;
    if (payload.auth_time !== undefined && (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + 300)) {
      return null;
    }
    if (typeof payload.sub !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sub)) return null;

    return {
      uid: payload.sub,
      email: String(payload.email || ''),
      name: String(payload.name || payload.email || 'Pengguna GCC'),
    };
  } catch {
    return null;
  }
}

export function checkRateLimit(uid: string): boolean {
  const now = Date.now();
  const prev = (rateBuckets.get(uid) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (prev.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(uid, prev);
    return false;
  }
  prev.push(now);
  rateBuckets.set(uid, prev);
  if (rateBuckets.size > 2000) {
    for (const [key, list] of rateBuckets.entries()) {
      const fresh = list.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (fresh.length === 0) rateBuckets.delete(key);
      else rateBuckets.set(key, fresh);
    }
  }
  return true;
}

export function parseJsonBody(req: any): Record<string, any> | null {
  if (req.body === undefined || req.body === null) return {};
  if (typeof req.body === 'string') {
    if (req.body.length > MAX_BODY_CHARS) return null;
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  if (typeof req.body === 'object' && !Array.isArray(req.body)) {
    return JSON.stringify(req.body).length <= MAX_BODY_CHARS ? req.body : null;
  }
  return null;
}

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({ apiKey });
}

export function extractGeminiError(err: any): { status: number; message: string } {
  const msg = String(err?.message || err || '').toLowerCase();
  if (msg.includes('api_key_invalid') || msg.includes('permission_denied') || msg.includes('403')) {
    return { status: 403, message: 'Kunci API Gemini belum valid atau tidak memiliki izin pada environment server.' };
  }
  if (msg.includes('resource_exhausted') || msg.includes('429') || msg.includes('quota')) {
    return { status: 429, message: 'Kuota layanan AI sedang penuh. Silakan coba beberapa saat lagi.' };
  }
  return { status: 500, message: 'Layanan AI sedang mengalami gangguan. Silakan coba beberapa saat lagi.' };
}

export async function authorizeAiRequest(req: any, res: any): Promise<{ user: VerifiedFirebaseUser; ai: GoogleGenAI } | null> {
  applySecurityHeaders(res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Metode tidak diizinkan.' });
    return null;
  }

  const header = String(req.headers?.authorization || '');
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Silakan masuk dengan Google terlebih dahulu untuk mengakses fitur AI.' });
    return null;
  }

  const token = header.slice(7).trim();
  const user = await verifyFirebaseIdToken(token);
  if (!user) {
    res.status(401).json({ error: 'Sesi Google tidak valid atau email belum terverifikasi.' });
    return null;
  }

  if (!checkRateLimit(user.uid)) {
    res.status(429).json({ error: 'Terlalu banyak permintaan AI. Tunggu sebentar sebelum mencoba lagi.' });
    return null;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Layanan AI belum aktif karena GEMINI_API_KEY belum diatur pada Environment Variables platform hosting.',
    });
    return null;
  }

  return { user, ai };
}
