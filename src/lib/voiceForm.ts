// Fill a whole form by speaking. Records her voice in the browser, turns it
// into a small WAV file (16 kHz mono, which every speech model accepts), and
// sends it with the form's JSON schema to the `voice-fill` Edge Function, which
// passes it to our n8n workflow. The answer is only a suggestion: the form shows
// it for confirmation, and nothing is saved until she says yes.
import { Platform } from 'react-native';
import type { Lang } from '../i18n';
import { supabase } from './supabase';

export type VoiceForm = 'job' | 'profile';
export type JsonSchema = { type: 'object'; properties: Record<string, Record<string, unknown>>; required?: string[] };
export type VoiceResult = { transcript: string; data: Record<string, unknown>; missing: string[] };
export type VoiceError = 'denied' | 'no_mic' | 'too_short' | 'not_configured' | 'limit' | 'network' | 'failed';

const MAX_SECONDS = 60;

type AC = typeof AudioContext;
const audioCtx = (): AC | null => {
  if (typeof window === 'undefined') return null;
  return (window.AudioContext ?? (window as unknown as { webkitAudioContext?: AC }).webkitAudioContext) ?? null;
};

export const voiceFormSupported = () =>
  Platform.OS === 'web' && typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
  && typeof MediaRecorder !== 'undefined' && !!audioCtx();

let configured: Promise<boolean> | null = null;
/** Is the n8n workflow set up on the server? Asked once per visit. */
export function voiceFormConfigured(): Promise<boolean> {
  configured ??= supabase.functions.invoke('voice-fill', { body: { action: 'status' } })
    .then(({ data }) => !!data?.configured).catch(() => false);
  return configured;
}

export type Recording = { stop: () => Promise<Blob>; cancel: () => void; seconds: () => number };

/** Start recording from the microphone. Stops by itself after a minute. */
export async function startRecording(onAutoStop: () => void): Promise<Recording> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (e) {
    const n = (e as DOMException).name;
    throw new Error(n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : 'no_mic');
  }
  const rec = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const started = Date.now();
  const done = new Promise<Blob>((res) => { rec.onstop = () => res(new Blob(chunks, { type: rec.mimeType || 'audio/webm' })); });
  const release = () => stream.getTracks().forEach((t) => t.stop());
  const timer = setTimeout(onAutoStop, MAX_SECONDS * 1000);
  rec.start(250);
  return {
    stop: async () => { clearTimeout(timer); if (rec.state !== 'inactive') rec.stop(); const b = await done; release(); return b; },
    cancel: () => { clearTimeout(timer); if (rec.state !== 'inactive') rec.stop(); release(); },
    seconds: () => (Date.now() - started) / 1000,
  };
}

/** Any recording the browser made → 16 kHz mono 16-bit WAV, as base64. */
async function toWavBase64(blob: Blob): Promise<{ base64: string; seconds: number }> {
  const C = audioCtx()!;
  const ctx = new C();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  ctx.close?.();
  const rate = 16000;
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
  const src = off.createBufferSource(); src.buffer = decoded; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const buf = new ArrayBuffer(44 + pcm.length * 2); const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) { const s = Math.max(-1, Math.min(1, pcm[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  const bytes = new Uint8Array(buf); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { base64: btoa(bin), seconds: decoded.duration };
}

/** Send the recording and the form's schema; get back suggested values. */
export async function understand(form: VoiceForm, lang: Lang, schema: JsonSchema, blob: Blob, context: { city?: string }): Promise<VoiceResult> {
  const { base64, seconds } = await toWavBase64(blob);
  if (seconds < 0.8) throw new Error('too_short');
  const { data, error } = await supabase.functions.invoke('voice-fill', {
    body: { form, lang, schema, audio: { mime: 'audio/wav', base64 }, context },
  });
  if (data?.ok) return { transcript: data.transcript ?? '', data: data.data ?? {}, missing: data.missing ?? [] };
  const reason = data?.reason as string | undefined;
  if (reason === 'not_configured' || reason === 'limit') throw new Error(reason);
  throw new Error(error && !data ? 'network' : 'failed');
}
