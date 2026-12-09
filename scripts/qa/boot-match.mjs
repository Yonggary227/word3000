// 미리 그린 첫 화면(public/index.html의 #boot)과 진짜 홈 화면(src/screens/Home.tsx)의 줄 위치가 같은지 비교한다
// 사용: node scripts/qa/serve.mjs 를 띄운 뒤 node scripts/qa/boot-match.mjs [주소]
import { openEdge } from './edge.mjs';

const url = process.argv[2] || 'http://localhost:5057/word3000/';
const t = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
const seed = JSON.stringify({
  done: [1, 2, 3, 1001, 2001],
  misses: { 5: 7, 1200: 5 },
  reviews: { 1: { due: t, step: 0 }, 2: { due: t + 2, step: 0 }, 3: { due: t - 1, step: 1 }, 1001: { due: t + 4, step: 0 }, 2001: { due: t + 9, step: 2 } },
  scope: 'left',
  order: 'shuffle',
  front: 'en',
  // 오늘 목표·연속 학습일·퀴즈 구간도 미리 그린 화면에 똑같이 나오는지 본다
  goal: 10,
  lastBand: 2,
  study: { day: t, ids: [1, 2, 3], streak: 2, streakDay: t - 1, log: {} },
});
// 화면에 보이는 글자 조각들의 [글자, 실제 글자 위치(위·왼쪽)] — 테두리·여백이 아니라 글자 자체의 위치를 잰다
const LINES = (root) => `(() => {
  const out = [];
  // 글자만 담은 가장 안쪽 요소 단위로 잰다 (진짜 화면은 '1'+'k'처럼 한 요소 안에 글자 조각이 여러 개일 수 있다)
  for (const n of ${root}.querySelectorAll('*')) {
    if (n.children.length || !n.textContent.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.height) out.push([n.textContent.trim(), Math.round(r.top), Math.round(r.left)]);
  }
  return out;
})()`;

const e = await openEdge();
try {
  await e.goto(url, 2000);
  await e.evaluate(`localStorage.setItem('w3000.v1', ${JSON.stringify(seed)})`);
  // 1) 앱 코드를 막고 미리 그린 화면만 본다 (오프라인 저장소가 앱 코드를 대신 내주지 않게 서비스 워커도 건너뛴다)
  await e.page.send('Network.enable');
  await e.page.send('Network.setBypassServiceWorker', { bypass: true });
  // GitHub Pages는 파일을 10분 동안 브라우저 캐시에 두게 해서, 캐시도 꺼야 앱 코드 요청을 막을 수 있다
  await e.page.send('Network.setCacheDisabled', { cacheDisabled: true });
  await e.page.send('Fetch.enable', { patterns: [{ urlPattern: '*/_expo/static/js/*' }] });
  e.page.on((d) => d.method === 'Fetch.requestPaused' && e.page.send('Fetch.failRequest', { requestId: d.params.requestId, errorReason: 'BlockedByClient' }));
  await e.goto(url, 2000);
  const boot = await e.evaluate(LINES(`document.getElementById('boot')`));
  await e.page.send('Fetch.disable');
  // 2) 진짜 화면
  await e.goto(url, 3500);
  const real = await e.evaluate(LINES(`document.getElementById('root')`));
  // 같은 글자가 여러 번 나오면(›, 0 / 1,000 등) 나온 순서대로 짝짓는다. 글꼴 반올림 차이로 1px까지는 같다고 본다.
  const seen = new Map();
  const nth = (list) => list.map(([txt, top, left]) => { const k = (seen.get(txt) ?? 0) + 1; seen.set(txt, k); return [`${txt}#${k}`, top, left]; });
  const bootN = nth(boot);
  seen.clear();
  const realMap = new Map(nth(real).map(([k, top, left]) => [k, [top, left]]));
  const diffs = bootN
    .filter(([k, top, left]) => { const r = realMap.get(k); return !r || Math.abs(r[0] - top) > 1 || Math.abs(r[1] - left) > 1; })
    .map(([k, top, left]) => `${k}: 미리 (${top}, ${left}) / 진짜 ${JSON.stringify(realMap.get(k))}`);
  console.log('비교한 줄:', boot.length);
  console.log(diffs.length ? '다른 줄:\n' + diffs.join('\n') : '✅ 모든 줄의 글자와 위치가 같음');
  process.exitCode = diffs.length ? 1 : 0;
} finally {
  e.close();
}
