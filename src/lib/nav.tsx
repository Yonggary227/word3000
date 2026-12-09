import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Platform } from 'react-native';

import type { Band } from './words';

const isWeb = Platform.OS === 'web';

// 화면이 몇 개뿐이라 화면 이동 도구(Expo Router) 대신 "지금 보는 화면 목록"을 직접 관리한다
export type Route =
  | { name: 'home' }
  | { name: 'study'; band?: Band; mode?: 'band' | 'review' | 'due' | 'hard' | 'single'; wordId?: number }
  // filter: 처음에 골라 둘 필터 (복습 카드에서 '목록으로 보기'로 올 때)
  | { name: 'search'; filter?: 'due' | 'done' | 'hard' }
  | { name: 'settings' }
  | { name: 'quiz' };

const isWordId = (id: unknown): id is number => Number.isInteger(id) && (id as number) >= 1 && (id as number) <= 3000;

// 웹: 단어 알림을 눌러 새로 열면 주소가 /word3000/?word=123 이다. 그 단어 카드부터 보여주고 주소는 깨끗하게 되돌린다.
function initialStack(): Route[] {
  const home: Route = { name: 'home' };
  if (!isWeb || typeof location === 'undefined') return [home];
  const id = Number(new URLSearchParams(location.search).get('word'));
  if (!isWordId(id)) return [home];
  window.history.replaceState(null, '', location.pathname);
  window.history.pushState(null, '');
  return [home, { name: 'study', mode: 'single', wordId: id }];
}

// 웹: 알림을 누르면 서비스 워커(scripts/sw-template.js)가 "이 단어를 열어 줘"라는 메모를 남긴다.
// 메모를 꺼내면서 지운다. 3분이 지난 메모는 버린다(알림을 누른 직후에만 의미가 있다).
const OPEN_URL = '/word3000/__open';
let taking: Promise<number | null> | null = null;
function takePendingWord(): Promise<number | null> {
  if (!isWeb || typeof caches === 'undefined') return Promise.resolve(null);
  // 여러 신호(앱이 앞으로 나옴 + 알림 메시지)가 동시에 와도 한 번만 꺼내도록 진행 중인 확인을 함께 쓴다
  taking ??= (async () => {
    try {
      const cache = await caches.open('word3000-state');
      const res = await cache.match(OPEN_URL);
      if (!res) return null;
      await cache.delete(OPEN_URL);
      const memo = await res.json();
      return isWordId(memo?.id) && Date.now() - memo.at < 3 * 60 * 1000 ? memo.id : null;
    } catch {
      return null;
    } finally {
      taking = null;
    }
  })();
  return taking;
}

type Nav = {
  route: Route;
  depth: number;
  // 화면을 새로 그려야 할 때마다 바뀌는 값 (같은 깊이에서 화면을 바꿔 끼운 경우 포함)
  screenKey: string;
  push: (route: Route) => void;
  // 지금 화면을 다른 화면으로 바꿔 끼운다 (뒤로 가면 그 이전 화면으로)
  replace: (route: Route) => void;
  back: () => void;
};

const NavContext = createContext<Nav | null>(null);

export function NavProvider({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<Route[]>(initialStack);
  const [replaced, setReplaced] = useState(0);
  const [startedWithWord] = useState(() => stack.length > 1);

  const pop = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);

  // 웹: 브라우저(안드로이드)의 뒤로 가기와 맞물리도록 화면을 옮길 때마다 기록을 남긴다
  useEffect(() => {
    if (!isWeb) return;
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, [pop]);

  // 안드로이드 앱: 기기의 뒤로 가기 버튼
  useEffect(() => {
    if (isWeb) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length <= 1) return false;
      pop();
      return true;
    });
    return () => sub.remove();
  }, [stack.length, pop]);

  // 웹: 알림을 눌러 들어온 경우 그 단어 카드를 연다. 앱이 켜질 때, 뒤에 있다가 앞으로 나올 때,
  // 서비스 워커가 알려 줄 때마다 메모를 확인한다 (아이폰이 어느 방식으로 앱을 여는지에 기대지 않는다).
  const depth = useRef(stack.length);
  depth.current = stack.length;
  useEffect(() => {
    if (!isWeb) return;
    const check = async () => {
      const id = await takePendingWord();
      if (id === null) return;
      // 홈 위에 그 단어 카드 한 장만 올린다 (뒤로 가면 홈)
      if (depth.current === 1) window.history.pushState(null, '');
      setStack((s) => [s[0], { name: 'study', mode: 'single', wordId: id }]);
      setReplaced((n) => n + 1);
    };
    // 주소(?word=)로 이미 그 카드를 열고 시작했으면 같은 메모는 버리기만 한다
    if (startedWithWord) void takePendingWord();
    else void check();
    const onVisible = () => document.visibilityState === 'visible' && void check();
    const onMessage = (e: MessageEvent) => e.data?.type === 'open-word' && void check();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', check);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
    // startedWithWord는 처음 한 번 정해지는 값이다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const push = useCallback((route: Route) => {
    if (isWeb) window.history.pushState(null, '');
    setStack((s) => [...s, route]);
  }, []);

  const replace = useCallback((route: Route) => {
    setStack((s) => [...s.slice(0, -1), route]);
    setReplaced((n) => n + 1);
  }, []);

  const back = useCallback(() => {
    if (isWeb) window.history.back();
    else pop();
  }, [pop]);

  const value = useMemo(
    () => ({
      route: stack[stack.length - 1],
      depth: stack.length,
      screenKey: `${stack.length}-${replaced}`,
      push,
      replace,
      back,
    }),
    [stack, replaced, push, replace, back],
  );

  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

export function useNav(): Nav {
  const nav = useContext(NavContext);
  if (!nav) throw new Error('useNav must be used inside NavProvider');
  return nav;
}
