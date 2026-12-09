// 기능 점검: 간격 복습, 설정 화면, 진도 백업(내보내기·불러오기), 알림(단어와 뜻)
// 사용: node scripts/qa/serve.mjs 를 띄운 뒤 node scripts/qa/features.mjs [주소=http://localhost:5057/word3000/]
import { readFileSync } from 'node:fs';

import { decodeProgress, encodeProgress } from '../../src/lib/backup.ts';
import { openEdge, sleep } from './edge.mjs';

const url = process.argv[2] || 'http://localhost:5057/word3000/';
const WORDS = JSON.parse(readFileSync(new URL('../../src/data/words.json', import.meta.url), 'utf8'));
const origin = new URL(url).origin;
const INTERVALS = [1, 3, 7, 30, 90]; // src/lib/store.tsx와 같아야 한다
const today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`);
};
const seed = (e, st) => e.evaluate(`localStorage.setItem('w3000.v1', ${JSON.stringify(JSON.stringify(st))})`);

const e = await openEdge();
try {
  await e.goto(url, 2500);

  // 1) 간격 복습 이전에 외운 단어는 1~7일 뒤로 나눠 일정을 붙인다
  await seed(e, { done: [1, 2, 3], misses: {}, scope: 'left', order: 'shuffle', front: 'en' });
  await e.goto(url, 2500);
  let st = await e.state();
  const t = today();
  check(
    '예전 외운 단어에 복습 일정 붙이기',
    [1, 2, 3].every((id) => st.reviews?.[id] && st.reviews[id].due >= t + 1 && st.reviews[id].due <= t + 7),
    JSON.stringify(st.reviews),
  );

  // 2) 오늘의 복습: 다시 볼 날이 된 3개만 나오고, 기억하면 다음 간격, 잊으면 외운 단어에서 빠진다
  await seed(e, {
    done: [1, 2, 3, 4],
    misses: {},
    reviews: { 1: { due: t, step: 0 }, 2: { due: t - 2, step: 1 }, 3: { due: t + 5, step: 0 }, 4: { due: t, step: 3 } },
    scope: 'left',
    order: 'shuffle',
    front: 'en',
  });
  await e.goto(url, 2500);
  const home = await e.text(1000);
  check('홈에 오늘의 복습 3개', /오늘의 복습[\s\S]*?3개/.test(home));
  await e.click('오늘의 복습');
  await sleep(700);
  check('오늘의 복습 카드 3장', (await e.text(60)).includes('1 / 3'));
  const firstId = await e.evaluate(`(() => { const s = JSON.parse(localStorage.getItem('w3000.v1')); return null; })()`);
  void firstId;
  await e.click('계속 기억해요');
  await sleep(400);
  await e.click('잊어버렸어요');
  await sleep(400);
  await e.click('계속 기억해요');
  await sleep(700);
  const end = await e.text(200);
  check('복습을 마치면 안내', end.includes('오늘 복습을 마쳤어요'), end.slice(0, 80));
  st = await e.state();
  const moved = [1, 2, 4].filter((id) => st.reviews[id] && st.reviews[id].due > t);
  const removed = [1, 2, 4].filter((id) => !st.done.includes(id));
  check('기억한 2개는 다음 간격으로', moved.length === 2, JSON.stringify(st.reviews));
  check(
    '간격이 단계대로 늘어남',
    moved.every((id) => {
      const before = { 1: 0, 2: 1, 4: 3 }[id];
      const step = Math.min(before + 1, INTERVALS.length - 1);
      return st.reviews[id].step === step && st.reviews[id].due === t + INTERVALS[step];
    }),
  );
  check('잊은 1개는 외운 단어에서 빠지고 헤맨 횟수 +1', removed.length === 1 && st.misses[removed[0]] === 1 && !st.reviews[removed[0]]);
  check('아직 날이 안 된 단어(3)는 그대로', st.reviews[3]?.due === t + 5);

  // 2-1) 복습 3종은 카드 아래 '목록으로 보기'로 같은 단어들을 목록으로 볼 수 있다
  await seed(e, {
    done: [1, 2, 3, 4],
    misses: { 5: 7, 40: 6, 9: 2 },
    reviews: { 1: { due: t, step: 0 }, 2: { due: t - 1, step: 0 }, 3: { due: t + 5, step: 0 }, 4: { due: t + 2, step: 1 } },
    scope: 'left',
    order: 'shuffle',
    front: 'en',
  });
  for (const [row, count, mustHave] of [
    ['오늘의 복습', '2개', 'able'],
    ['외운 단어 전체', '4개', 'above'],
    ['어려운 단어 복습', '2개', '헤맨 7번'],
  ]) {
    await e.goto(url, 2500);
    await e.click(row);
    await sleep(600);
    const clicked = await e.click('목록으로 보기');
    await sleep(700);
    const listText = await e.text(600);
    check(`${row} → 목록으로 보기 (${count})`, clicked === 'ok' && listText.startsWith('← 처음\n' + count) && listText.includes(mustHave), listText.slice(0, 40).replace(/\n/g, ' '));
  }
  await e.click('← 처음');
  await sleep(600);
  check('목록에서 ← 처음을 누르면 홈으로', (await e.text(200)).includes('가장 자주 쓰이는'));
  await e.goto(url, 2500);
  await e.click('1k');
  await sleep(600);
  check("구간 학습 카드에는 '목록으로 보기'가 없음", (await e.click('목록으로 보기')).startsWith('no button'));

  // 3) 설정 화면: 홈에는 학습 설정·백업이 없고, 톱니바퀴를 누르면 설정 화면에 있다. 바꾼 설정은 저장된다.
  await e.goto(url, 2500);
  const homeText = await e.text(2000);
  check('홈에 학습 설정·백업이 없음', !homeText.includes('학습 설정') && !homeText.includes('진도 내보내기'));
  await e.evaluate(`document.querySelector('[aria-label="설정"]').click()`);
  await sleep(600);
  const setText = await e.text(2000);
  check('톱니바퀴 → 설정 화면', ['학습 설정', '보여줄 단어', '순서', '먼저 보여줄 면', '백업', '진도 내보내기', '진도 불러오기'].every((x) => setText.includes(x)));
  await e.click('알파벳순');
  await sleep(300);
  check('설정 화면에서 바꾼 설정이 저장됨', (await e.state()).order === 'abc');
  await e.click('섞기');
  await sleep(300);
  await e.click('← 처음');
  await sleep(600);
  check('← 처음으로 홈에 돌아옴', (await e.text(200)).includes('가장 자주 쓰이는'));

  // 4) 진도 내보내기(설정 화면): 공유 창으로 넘어간 코드를 풀면 지금 진도와 같다
  await e.evaluate(`document.querySelector('[aria-label="설정"]').click()`);
  await sleep(600);
  await e.evaluate(`navigator.share = async (d) => { window.__shared = d.text || d.message || d.title; }`);
  await e.click('진도 내보내기');
  await sleep(800);
  const shared = await e.evaluate('window.__shared');
  check('내보내기 코드가 "단어3000:"으로 시작', typeof shared === 'string' && shared.startsWith('단어3000:'), String(shared).slice(0, 40));
  if (typeof shared === 'string') {
    const { progress } = await decodeProgress(shared);
    st = await e.state();
    check(
      '코드를 풀면 지금 진도와 같음',
      JSON.stringify(progress.done.sort()) === JSON.stringify([...st.done].sort()) &&
        JSON.stringify(progress.misses) === JSON.stringify(st.misses) &&
        JSON.stringify(progress.reviews) === JSON.stringify(st.reviews),
    );
    console.log('   코드 길이:', shared.length, '글자');
  }

  // 5) 진도 불러오기: 다른 진도 코드를 붙여 넣으면 확인을 거쳐 그 진도로 바뀐다
  const other = { done: [10, 20, 1500], misses: { 10: 6 }, reviews: { 10: { due: t + 3, step: 1 } }, options: { scope: 'all', order: 'abc', front: 'ko', lastBand: 2 } };
  const code = await encodeProgress(other);
  const big = await encodeProgress({
    done: Array.from({ length: 3000 }, (_, i) => i + 1),
    misses: Object.fromEntries(Array.from({ length: 400 }, (_, i) => [i * 7 + 1, (i % 9) + 1])),
    reviews: Object.fromEntries(Array.from({ length: 3000 }, (_, i) => [i + 1, { due: t + (i % 90), step: i % 5 }])),
    options: other.options,
  });
  console.log('   3,000개를 모두 외웠을 때 코드 길이:', big.length, '글자');
  await e.click('진도 불러오기');
  await sleep(600);
  await e.evaluate(`document.querySelector('textarea').focus()`);
  await e.page.send('Input.insertText', { text: '  ' + code + '\n' });
  await sleep(300);
  e.dialogs.length = 0;
  await e.click('불러오기');
  await sleep(900);
  st = await e.state();
  check('바꾸기 전에 확인을 물음', e.dialogs.some((m) => m.includes('바꿀까요')), e.dialogs[0]);
  check(
    '불러온 진도로 바뀜',
    JSON.stringify(st.done) === JSON.stringify(other.done) && st.misses[10] === 6 && st.reviews[10]?.step === 1 && st.front === 'ko' && st.lastBand === 2,
    JSON.stringify(st),
  );
  // 엉터리 코드는 거절
  await e.click('진도 불러오기');
  await sleep(500);
  await e.evaluate(`document.querySelector('textarea').focus()`);
  await e.page.send('Input.insertText', { text: 'hello world' });
  e.dialogs.length = 0;
  await e.click('불러오기');
  await sleep(500);
  check('엉터리 코드는 거절', e.dialogs.some((m) => m.includes('진도 코드가 아니에요')) && (await e.state()).done.length === 3);
  await e.click('닫기');

  // 6) 알림: 앱을 열지 않아도 공부가 되게 영어 단어(제목)와 뜻(내용)을 함께 보여준다
  await e.browser.send('Browser.grantPermissions', { origin, permissions: ['notifications'] });
  let regId = null;
  e.page.on((d) => {
    if (d.method === 'ServiceWorker.workerRegistrationUpdated') {
      const r = d.params.registrations.find((x) => x.scopeURL.startsWith(origin + '/word3000/') && !x.isDeleted);
      if (r) regId = r.registrationId;
    }
  });
  await e.page.send('ServiceWorker.enable');
  await e.goto(url, 6000);
  await e.page.send('ServiceWorker.deliverPushMessage', { origin, registrationId: regId, data: '' });
  await sleep(600);
  const notes = await e.evaluate(`navigator.serviceWorker.ready.then((r) => r.getNotifications()).then((ns) => ns.map((n) => [n.title, n.body]))`);
  check('알림에 영어 단어와 뜻이 함께 보임', notes?.length === 1 && /^[a-z]+$/i.test(notes[0][0]) && /[가-힣~]/.test(notes[0][1]) && !notes[0][1].includes('떠올려'), JSON.stringify(notes));

  await e.goto(url + '?word=143', 3000); // certain, 설정은 front: 'ko'
  const front = await e.evaluate(
    `(() => { const f = [...document.querySelectorAll('div')].filter((d) => getComputedStyle(d).borderTopLeftRadius === '24px').find((d) => Number(getComputedStyle(d).opacity) > 0.5); return f && f.innerText; })()`,
  );
  check("알림 카드는 '먼저 보여줄 면' 설정을 따름(한글 먼저)", /확실한/.test(front || '') && !/certain/.test(front || ''), (front || '').replace(/\n/g, ' '));

  // 6-1) 알림을 누르면 앱이 어떤 상태든 그 단어 카드가 뜬다
  // (가) 앱이 홈 화면으로 켜져 있을 때: 서비스 워커 안에서 알림 누르기를 흉내 낸다
  await e.goto(url, 5000);
  await e.page.send('ServiceWorker.deliverPushMessage', { origin, registrationId: regId, data: '' });
  await sleep(800);
  const clickedNote = await e.evaluateInWorker(
    `(async () => { const [n] = await self.registration.getNotifications(); if (!n) return { error: 'no notification' }; self.dispatchEvent(new NotificationEvent('notificationclick', { notification: n })); return { word: n.title, id: n.data.id }; })()`,
  );
  await sleep(1500);
  const afterClick = await e.text(120);
  check(
    '앱이 켜져 있을 때 알림을 누르면 그 단어 카드',
    !!clickedNote.word && afterClick.includes('알림 단어') && (await e.state()) && /1 \/ 1/.test(afterClick),
    JSON.stringify(clickedNote) + ' → ' + afterClick.replace(/\n/g, ' ').slice(0, 50),
  );
  await e.evaluate('history.back()');
  await sleep(600);
  check('알림 카드에서 뒤로 가면 홈', (await e.text(200)).includes('가장 자주 쓰이는'));
  // (나) 앱이 주소 없이 새로 열릴 때(아이폰이 시작 화면으로 여는 경우): 남겨 둔 메모로 그 카드를 연다
  const memo = (id, at) => `caches.open('word3000-state').then((c) => c.put('/word3000/__open', new Response(JSON.stringify({ id: ${id}, at: ${at} }))))`;
  await e.evaluate(memo(2001, 'Date.now()'));
  await e.goto(url, 3500);
  check('메모가 있으면 새로 열 때 그 단어 카드', /알림 단어[\s\S]*abandon/.test(await e.text(120)));
  // (다) 뒤에 있던 앱이 앞으로 나올 때
  await e.goto(url, 3000);
  await e.evaluate(memo(2003, 'Date.now()'));
  await e.evaluate(`window.dispatchEvent(new Event('focus'))`);
  await sleep(900);
  check('앱이 앞으로 나올 때 메모가 있으면 그 단어 카드', /알림 단어[\s\S]*abroad/.test(await e.text(120)));
  // (라) 오래된 메모(3분 넘음)는 무시하고 홈을 보여준다
  await e.evaluate(memo(2001, 'Date.now() - 10 * 60 * 1000'));
  await e.goto(url, 3000);
  check('오래된 메모는 무시', (await e.text(200)).includes('가장 자주 쓰이는'));

  // 7) 예문 속 낯선 단어의 뜻: accuse 카드 뒷면에 'lying 거짓말하는 것'이 보인다
  await e.goto(url + '?word=1006', 3000);
  await e.evaluate(`[...document.querySelectorAll('div')].find((d) => d.getAttribute('aria-label') === '카드 뒤집기').click()`);
  await sleep(700);
  const back = await e.evaluate(
    `(() => { const f = [...document.querySelectorAll('div')].filter((d) => getComputedStyle(d).borderTopLeftRadius === '24px').find((d) => Number(getComputedStyle(d).opacity) > 0.5); return f && f.innerText; })()`,
  );
  check('카드 뒷면에 예문 단어 뜻', /He was accused of lying\./.test(back || '') && /lying\s+거짓말하는 것/.test(back || ''), (back || '').replace(/\n/g, ' ').slice(0, 90));

  // 8) 하루 목표·연속 학습일, 뜻 맞히기 퀴즈
  const base = { done: [], misses: {}, reviews: {}, scope: 'left', order: 'shuffle', front: 'en', lastBand: 1 };
  const band1 = new Map(WORDS.filter((w) => w.band === 1).map((w) => [w.word, w]));
  await seed(e, { ...base, goal: 10 });
  await e.goto(url, 2500);
  let homeNow = await e.text(400);
  check('홈에 오늘 목표 (0 / 10, 10개 남음)', homeNow.includes('오늘 0 / 10') && homeNow.includes('10개 남음'), homeNow.slice(0, 70).replace(/\n/g, ' '));
  await e.click('뜻 맞히기 퀴즈');
  await sleep(700);
  const wrongWords = [];
  let quizOk = true;
  for (let i = 0; i < 10; i++) {
    const lines = (await e.text(600)).split('\n');
    const at = lines.indexOf('1k 퀴즈');
    const word = band1.get(lines[at + 1]);
    const choices = lines.slice(at + 3, at + 7);
    if (lines[at - 1] !== `${i + 1} / 10` || !word || choices.length !== 4 || !choices.includes(word.meaning) || new Set(choices).size !== 4) {
      quizOk = false;
      console.log('   퀴즈 화면이 이상함:', JSON.stringify(lines.slice(0, 10)));
      break;
    }
    // 3번째·7번째 문제는 일부러 틀린다
    const miss = i === 2 || i === 6;
    const pickText = miss ? choices.find((c) => c !== word.meaning) : word.meaning;
    await e.evaluate(`[...document.querySelectorAll('[role=button]')].find((b) => b.textContent === ${JSON.stringify(pickText)}).click()`);
    if (miss) {
      wrongWords.push(word);
      await sleep(300);
      await e.click(i === 9 ? '결과 보기' : '다음 문제');
      await sleep(300);
    } else await sleep(1000);
  }
  const resultText = await e.text(400);
  st = await e.state();
  check('퀴즈 10문제: 문제마다 단어와 서로 다른 보기 4개(정답 포함)', quizOk);
  check('퀴즈 결과 8 / 10, 틀린 단어 2개 표시', quizOk && resultText.includes('8 / 10') && wrongWords.every((w) => resultText.includes(w.word)), resultText.slice(0, 60).replace(/\n/g, ' '));
  check('틀린 단어만 헤맨 횟수 +1, 외운 단어는 그대로', quizOk && Object.keys(st.misses).length === 2 && wrongWords.every((w) => st.misses[w.id] === 1) && st.done.length === 0);
  check('퀴즈로 푼 10개가 오늘 공부한 단어로, 목표 달성 1일째', st.study?.ids.length === 10 && st.study.streak === 1 && st.study.streakDay === t, JSON.stringify({ n: st.study?.ids.length, streak: st.study?.streak }));
  await e.click('한 판 더');
  await sleep(700);
  check('한 판 더 → 새 퀴즈 1 / 10', (await e.text(60)).includes('1 / 10'));
  await e.click('← 처음');
  await sleep(600);
  homeNow = await e.text(400);
  check('홈에 목표 달성 · 1일 연속', homeNow.includes('오늘 10 / 10') && homeNow.includes('목표 달성 · 1일 연속'), homeNow.slice(0, 70).replace(/\n/g, ' '));

  // 어제까지 3일 연속이었으면 오늘도 이어지고, 카드에서 답한 단어도 오늘 공부한 단어로 센다
  await seed(e, { ...base, goal: 10, study: { day: t - 1, ids: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], streak: 3, streakDay: t - 1, log: {} } });
  await e.goto(url, 2500);
  check('어제까지 3일 연속 → "3일 연속 · 10개 남음"', (await e.text(400)).includes('3일 연속 · 10개 남음'));
  await e.click('1k');
  await sleep(600);
  await e.click('외웠어요');
  await sleep(300);
  await e.click('다시 볼게요');
  await sleep(300);
  await e.click('← 목록');
  await sleep(600);
  check('카드에서 답한 2개가 오늘 공부한 단어로', (await e.text(400)).includes('오늘 2 / 10'));
  // 하루를 건너뛰면 연속 기록이 끊긴다
  await seed(e, { ...base, goal: 10, study: { day: t - 2, ids: [1], streak: 3, streakDay: t - 2, log: {} } });
  await e.goto(url, 2500);
  homeNow = await e.text(400);
  check('하루를 건너뛰면 연속 기록이 끊김', homeNow.includes('오늘 0 / 10') && !homeNow.includes('일 연속'));
  // 퀴즈·알림 구간: 구간을 열어보기만 해서는 안 바뀌고, 그 구간 카드에서 답하면 바뀐다. 설정에서 직접 고를 수도 있다.
  await seed(e, { ...base, goal: 10 });
  await e.goto(url, 2500);
  await e.click('2k');
  await sleep(600);
  await e.click('← 목록');
  await sleep(600);
  check('2k를 열어보기만 하면 퀴즈·알림 구간은 그대로 1k', (await e.state()).lastBand === 1 && (await e.text(900)).includes('1k 단어 10문제'));
  await e.click('2k');
  await sleep(600);
  await e.click('다시 볼게요');
  await sleep(300);
  await e.click('← 목록');
  await sleep(600);
  check('2k 카드에서 답하면 2k로 바뀜', (await e.state()).lastBand === 2 && (await e.text(900)).includes('2k 단어 10문제'));
  await e.evaluate(`document.querySelector('[aria-label="설정"]').click()`);
  await sleep(600);
  check('설정에 퀴즈·알림 구간', (await e.text(900)).includes('퀴즈·알림 구간'));
  await e.click('1k');
  await sleep(300);
  await e.click('← 처음');
  await sleep(600);
  check('설정에서 1k로 되돌림', (await e.state()).lastBand === 1 && (await e.text(900)).includes('1k 단어 10문제'));
  await e.click('뜻 맞히기 퀴즈');
  await sleep(700);
  check('퀴즈가 1k로 시작', (await e.text(80)).includes('1k 퀴즈'));
  // 설정에서 하루 목표 바꾸기
  await seed(e, { ...base, goal: 10, study: { day: t - 2, ids: [1], streak: 3, streakDay: t - 2, log: {} } });
  await e.goto(url, 2500);
  await e.evaluate(`document.querySelector('[aria-label="설정"]').click()`);
  await sleep(600);
  await e.click('30');
  await sleep(300);
  check('설정에서 하루 목표를 30으로', (await e.state()).goal === 30);
  await e.click('← 처음');
  await sleep(600);
  check('홈에 바뀐 목표 반영', (await e.text(400)).includes('오늘 0 / 30'));

  check('화면 오류 없음', e.errors.length === 0, e.errors.join(' | '));
} finally {
  e.close();
}
console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
process.exit(failed ? 1 : 0);
