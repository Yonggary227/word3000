// 휴대폰 크기 화면 캡처
// 사용: node scripts/qa/shot.mjs <저장할.png> [주소] [light|dark] [캡처 전에 누를 버튼(aria-label 또는 글자)]
import { writeFileSync } from 'node:fs';

import { openEdge, sleep } from './edge.mjs';

const [, , out, url = 'http://localhost:5057/word3000/', scheme = 'light', press] = process.argv;
const e = await openEdge();
try {
  await e.page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await e.page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await e.goto(url, 3500);
  if (press) {
    const byLabel = await e.evaluate(
      `(() => { const b = document.querySelector('[aria-label=${JSON.stringify(press)}]'); if (!b) return false; b.click(); return true; })()`,
    );
    if (!byLabel) console.log(await e.click(press));
    await sleep(900);
  }
  const shot = await e.page.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('saved', out);
} finally {
  e.close();
}
