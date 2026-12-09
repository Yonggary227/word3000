// 헤드리스 Edge를 띄워 개발자 도구 프로토콜(CDP)로 조종하는 작은 도우미. 점검 스크립트들이 함께 쓴다.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client(sock) {
  let id = 0;
  const pending = new Map();
  const listeners = [];
  sock.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) {
      pending.get(d.id)(d);
      pending.delete(d.id);
    } else if (d.method) listeners.forEach((l) => l(d));
  };
  return {
    send: (method, params = {}) =>
      new Promise((r) => {
        const i = ++id;
        pending.set(i, r);
        sock.send(JSON.stringify({ id: i, method, params }));
      }),
    on: (fn) => listeners.push(fn),
  };
}

// width·height: 휴대폰 화면 크기. 확인창(confirm·alert)은 자동으로 '확인'을 누르고 내용을 dialogs에 모은다.
export async function openEdge({ width = 390, height = 844 } = {}) {
  const port = 9400 + Math.floor(Math.random() * 500);
  const profile = mkdtempSync(join(tmpdir(), 'w3000-edge-'));
  spawn(EDGE, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], {
    stdio: 'ignore',
  });
  let targets;
  for (let i = 0; i < 60 && !targets; i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    } catch {
      await sleep(250);
    }
  }
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const bsock = new WebSocket(version.webSocketDebuggerUrl);
  const psock = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await Promise.all([new Promise((r) => (bsock.onopen = r)), new Promise((r) => (psock.onopen = r))]);
  const browser = client(bsock);
  const page = client(psock);
  const dialogs = [];
  const errors = [];
  page.on((d) => {
    if (d.method === 'Page.javascriptDialogOpening') {
      dialogs.push(d.params.message);
      page.send('Page.handleJavaScriptDialog', { accept: true });
    }
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description?.slice(0, 200) || 'exception');
  });
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });

  const evaluate = async (expr) =>
    (await page.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;

  return {
    // 서비스 워커 안에서 코드를 실행한다 (알림 누르기 흉내 등). 서비스 워커가 깨어 있을 때만 된다.
    evaluateInWorker: async (expr) => {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const target = list.find((x) => x.type === 'service_worker');
      if (!target) return { error: 'no service worker target' };
      const sock = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise((r) => (sock.onopen = r));
      const sw = client(sock);
      const res = await sw.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      sock.close();
      return res.result?.result?.value ?? { error: JSON.stringify(res.result?.exceptionDetails ?? res).slice(0, 300) };
    },
    browser,
    page,
    dialogs,
    errors,
    evaluate,
    goto: async (url, wait = 3000) => {
      await page.send('Page.navigate', { url });
      await sleep(wait);
    },
    // 글자가 label로 시작하는 버튼을 누른다
    click: (label) =>
      evaluate(
        `(() => { const b = [...document.querySelectorAll('[role=button],[role=checkbox]')].find((x) => x.textContent.trim().startsWith(${JSON.stringify(label)})); if (!b) return 'no button: ' + ${JSON.stringify(label)}; b.click(); return 'ok'; })()`,
      ),
    text: (n = 400) => evaluate(`document.body.innerText.slice(0, ${n})`),
    state: () => evaluate(`JSON.parse(localStorage.getItem('w3000.v1') || 'null')`),
    close: () => {
      bsock.close();
      psock.close();
      const tag = profile.split(/[\\/]/).pop();
      const kill = `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*${tag}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
      spawnSync('powershell', ['-NoProfile', '-Command', kill], { stdio: 'ignore' });
    },
  };
}
