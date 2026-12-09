// 진도 백업: 진도 전체를 "단어3000:..." 한 줄 코드로 바꾸고, 그 코드를 다시 진도로 되돌린다.
// 코드를 카카오톡·메모 등에 보관해 두면 휴대폰을 바꾸거나 앱을 지워도 되살릴 수 있다.
import type { Options, Progress, Review, Study } from './store';

const PREFIX = '단어3000:';

// 브라우저가 지원하면 gzip으로 줄인다(z), 아니면 그대로(p)
async function squeeze(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  if (typeof CompressionStream === 'undefined') return 'p' + toB64(bytes);
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return 'z' + toB64(new Uint8Array(await new Response(stream).arrayBuffer()));
}

async function unsqueeze(body: string): Promise<string> {
  const kind = body[0];
  const bytes = fromB64(body.slice(1));
  if (kind === 'p') return new TextDecoder().decode(bytes);
  if (kind !== 'z' || typeof DecompressionStream === 'undefined') throw new Error('unsupported');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

function toB64(bytes: Uint8Array) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64(text: string) {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function encodeProgress(p: Progress): Promise<string> {
  // v: 형식 번호, s: 만든 시각. 단어 id는 1~3000이다.
  return PREFIX + (await squeeze(JSON.stringify({ v: 1, s: Date.now(), ...p })));
}

export type DecodedBackup = { progress: Progress; savedAt: number };

// 잘못된 코드면 Error를 던진다. 붙여 넣을 때 섞인 공백·줄바꿈은 무시한다.
export async function decodeProgress(code: string): Promise<DecodedBackup> {
  const clean = code.replace(/\s+/g, '');
  const at = clean.indexOf(PREFIX);
  if (at < 0) throw new Error('not a backup');
  const data = JSON.parse(await unsqueeze(clean.slice(at + PREFIX.length)));
  if (data?.v !== 1 || !Array.isArray(data.done)) throw new Error('bad backup');
  const isId = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 3000;
  const done: number[] = data.done.filter(isId);
  const misses: Record<number, number> = {};
  for (const [k, v] of Object.entries(data.misses ?? {})) {
    if (isId(Number(k)) && Number.isInteger(v) && (v as number) > 0) misses[Number(k)] = v as number;
  }
  const reviews: Record<number, Review> = {};
  for (const [k, v] of Object.entries(data.reviews ?? {})) {
    const r = v as Review;
    if (isId(Number(k)) && Number.isInteger(r?.due) && Number.isInteger(r?.step)) reviews[Number(k)] = { due: r.due, step: r.step };
  }
  // options·study는 불러올 때 store가 다시 검사해서 잘못된 값은 기본값으로 바꾼다
  const progress: Progress = { done, misses, reviews, options: (data.options ?? {}) as Options, study: data.study as Study | undefined };
  return { progress, savedAt: Number(data.s) || 0 };
}
