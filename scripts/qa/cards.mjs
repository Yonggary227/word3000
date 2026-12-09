// 카드 잘림 점검: 넘치기 쉬운 단어들을 ?word=ID로 하나씩 열어 앞면·뒷면 글자가 카드 밖으로 나가는지 잰다
// (긴 단어, 뜻이 3개인 단어, 글자가 많은 단어, 단어 뜻이 여러 줄 붙은 단어 × 영어 먼저/한글 먼저)
// 사용: node scripts/qa/serve.mjs 를 띄운 뒤 node scripts/qa/cards.mjs [주소] [너비=375] [높이=667] [단어1,단어2,...]
import { readFileSync } from 'node:fs';

import { openEdge, sleep } from './edge.mjs';

const [, , url = 'http://localhost:5057/word3000/', W = '375', H = '667', only = ''] = process.argv;
const words = JSON.parse(readFileSync(new URL('../../src/data/words.json', import.meta.url), 'utf8'));
const glossLen = (g) => (g || []).reduce((n, [en, ko]) => n + en.length + ko.length + 4, 0);
const textLen = (w) =>
  w.senses
    ? w.senses.reduce((n, s) => n + s.meaning.length + s.example.length + s.exampleKo.length + glossLen(s.glosses), 0)
    : w.meaning.length + w.example.length + w.exampleKo.length + glossLen(w.glosses);
const pick = new Map();
const add = (list) => list.forEach((w) => pick.set(w.id, w));
if (only) add(words.filter((w) => only.split(',').includes(w.word)));
else {
  add(words.filter((w) => w.word.length >= 10));
  add(words.filter((w) => w.senses?.length >= 3));
  add(words.filter((w) => w.senses?.filter((s) => s.glosses).length >= 2));
  add([...words].sort((a, b) => textLen(b) - textLen(a)).slice(0, 80));
  add([...words].sort((a, b) => b.meaning.length - a.meaning.length).slice(0, 20));
  add([...words].sort((a, b) => glossLen(b.glosses) - glossLen(a.glosses)).slice(0, 30));
}
const list = [...pick.values()];
console.log('점검할 단어:', list.length);

// 보이는 면(불투명한 면) 안에서 넘치는 글자 찾기. 줄여 맞춘 경우 그 비율(scale)도 알려준다.
const CHECK = `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const faces = () => [...document.querySelectorAll('div')].filter((d) => getComputedStyle(d).borderTopLeftRadius === '24px');
  const visible = () => faces().find((f) => Number(getComputedStyle(f).opacity) > 0.5);
  const over = (face) => {
    const out = [];
    const fr = face.getBoundingClientRect();
    for (const el of face.querySelectorAll('div')) {
      if ([...el.children].some((c) => c.tagName === 'DIV')) continue;
      if (!el.textContent.trim()) continue;
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      const label = el.textContent.slice(0, 24);
      if (el.scrollWidth > el.clientWidth + 1) out.push('가로 잘림: ' + label);
      else if (r.right > fr.right + 1 || r.left < fr.left - 1) out.push('옆으로 나감: ' + label);
      else if (r.bottom > fr.bottom + 1 || r.top < fr.top - 1) out.push('위아래로 나감: ' + label);
    }
    return out;
  };
  let f = visible();
  if (!f) return { issues: ['카드 없음'], scale: 1 };
  const issues = over(f).map((x) => '앞면 ' + x);
  const card = [...document.querySelectorAll('div')].find((d) => d.getAttribute('aria-label') === '카드 뒤집기');
  card && card.click();
  await sleep(650);
  f = visible();
  if (!f) return { issues: issues.concat('뒷면 없음'), scale: 1 };
  let scale = 1;
  for (const el of f.querySelectorAll('div')) {
    const m = /matrix\\(([\\d.]+)/.exec(getComputedStyle(el).transform);
    if (m && Number(m[1]) < scale) scale = Number(m[1]);
  }
  return { issues: issues.concat(over(f).map((x) => '뒷면 ' + x)), scale };
})()`;

const e = await openEdge({ width: Number(W), height: Number(H) });
const report = [];
let minScale = 1;
let shrunk = 0;
try {
  await e.goto(url, 3500);
  for (const mode of ['en', 'ko']) {
    await e.evaluate(`localStorage.setItem('w3000.v1', JSON.stringify({ done: [], misses: {}, scope: 'left', order: 'shuffle', front: '${mode}' }))`);
    for (const w of list) {
      await e.goto(url + '?word=' + w.id, 1100);
      const res = (await e.evaluate(CHECK)) || { issues: ['점검 실패'], scale: 1 };
      if (res.issues.length) report.push(`${mode} ${w.word} → ${res.issues.join(' | ')}`);
      if (res.scale < 0.999) {
        shrunk++;
        if (res.scale < minScale) minScale = res.scale;
      }
    }
    console.log(mode === 'en' ? '영어 먼저' : '한글 먼저', '끝. 지금까지 문제', report.length);
  }
} finally {
  e.close();
}
console.log(`화면 ${W}x${H} · 카드 ${list.length * 2}장 · 문제 ${report.length}건 · 화면 오류 ${e.errors.length}건`);
console.log(`줄여서 맞춘 카드 ${shrunk}장 (가장 많이 줄인 비율 ${Math.round(minScale * 100)}%)`);
report.slice(0, 30).forEach((r) => console.log(' -', r));
e.errors.slice(0, 5).forEach((x) => console.log(' 오류:', x));
process.exit(report.length || e.errors.length ? 1 : 0);
