import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { shareStateWithWorker } from './push';

// 프로토타입과 같은 키·구조에 헤맨 횟수(misses), 간격 복습 일정(reviews), 하루 학습 기록(study)을 더했다
const KEY = 'w3000.v1';

export const GOALS = [10, 20, 30, 50] as const;
export type Goal = (typeof GOALS)[number];

export type Options = {
  scope: 'left' | 'all';
  order: 'shuffle' | 'abc';
  front: 'en' | 'ko';
  // 마지막으로 공부한 구간: 알림 단어·'이어서 공부하기'·퀴즈가 이 구간을 따른다
  lastBand: 1 | 2 | 3;
  // 하루 목표: 하루에 공부할 단어 수
  goal: Goal;
};

const DEFAULT_OPTIONS: Options = { scope: 'left', order: 'shuffle', front: 'en', lastBand: 1, goal: 20 };

// 이 횟수 이상 헤맨 단어를 '어려운 단어'로 모아 복습한다
export const HARD_MIN = 5;

// 간격 복습: 외운 단어를 1일 → 3일 → 7일 → 30일 → 90일 뒤에 다시 보여준다.
// step은 지금 기다리는 간격의 순서(0이면 1일 뒤), due는 다시 볼 날(today() 기준 날짜 번호).
export const INTERVALS = [1, 3, 7, 30, 90];
export type Review = { due: number; step: number };

// 하루 학습 기록. 카드에서 답하거나 퀴즈를 푼 단어를 '오늘 공부한 단어'로 센다(같은 단어는 하루에 한 번만).
// day·ids: 가장 최근에 공부한 날과 그날 공부한 단어, streak·streakDay: 연속으로 목표를 채운 날 수와 마지막으로 채운 날,
// log: 날짜별 공부한 단어 수
export type Study = { day: number; ids: number[]; streak: number; streakDay: number; log: Record<number, number> };
const NO_STUDY: Study = { day: 0, ids: [], streak: 0, streakDay: 0, log: {} };

// 이 휴대폰 시간대 기준 '오늘'의 날짜 번호 (1970-01-01부터 며칠째)
export function today(): number {
  return Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
}

// 홈 화면에 보여줄 오늘의 진행 상황. public/index.html의 미리 그린 첫 화면도 같은 계산을 한다.
export function goalStatus(study: Study, goal: number) {
  const t = today();
  const count = study.day === t ? study.ids.length : 0;
  // 어제까지 이어 왔으면 연속 기록은 살아 있다(오늘 채우면 +1). 하루를 건너뛰면 끊긴다.
  const streak = study.streakDay >= t - 1 ? study.streak : 0;
  const reached = count >= goal;
  const left = Math.max(0, goal - count);
  const note = reached ? `목표 달성 · ${streak}일 연속` : streak > 0 ? `${streak}일 연속 · ${left}개 남음` : `${left}개 남음`;
  return { count, streak, reached, note, percent: Math.min(100, Math.round((count / goal) * 100)) };
}

// 백업·불러오기에 쓰는 진도 전체
export type Progress = {
  done: number[];
  misses: Record<number, number>;
  reviews: Record<number, Review>;
  options: Options;
  study?: Study;
};

type Store = {
  loaded: boolean;
  done: Set<number>;
  // 단어별 헤맨 횟수('다시 볼게요'·'잊어버렸어요'·퀴즈 오답 수). 외워도 지우지 않는다.
  misses: Record<number, number>;
  reviews: Record<number, Review>;
  study: Study;
  options: Options;
  setDone: (id: number, value: boolean) => void;
  // 복습에서 '계속 기억해요': 다시 볼 날이 됐으면 다음 간격으로 미룬다
  remember: (id: number) => void;
  addMiss: (id: number) => void;
  // 카드에서 답했거나 퀴즈를 푼 단어를 오늘 공부한 단어로 센다
  markStudied: (id: number) => void;
  setOption: <K extends keyof Options>(key: K, value: Options[K]) => void;
  exportProgress: () => Progress;
  importProgress: (p: Progress) => void;
};

const StoreContext = createContext<Store | null>(null);

function readOptions(saved: Partial<Options> | undefined): Options {
  return {
    scope: saved?.scope === 'all' ? 'all' : 'left',
    order: saved?.order === 'abc' ? 'abc' : 'shuffle',
    front: saved?.front === 'ko' ? 'ko' : 'en',
    lastBand: saved?.lastBand === 2 || saved?.lastBand === 3 ? saved.lastBand : 1,
    goal: GOALS.includes(saved?.goal as Goal) ? (saved!.goal as Goal) : 20,
  };
}

function readStudy(saved: Partial<Study> | undefined): Study {
  if (!saved || !Number.isInteger(saved.day) || !Array.isArray(saved.ids)) return NO_STUDY;
  return {
    day: saved.day!,
    ids: saved.ids.filter((id) => Number.isInteger(id)),
    streak: Number.isInteger(saved.streak) ? saved.streak! : 0,
    streakDay: Number.isInteger(saved.streakDay) ? saved.streakDay! : 0,
    log: saved.log && typeof saved.log === 'object' ? saved.log : {},
  };
}

// 일정이 없는 외운 단어(간격 복습 이전에 외운 것)는 한꺼번에 몰리지 않게 1~7일 뒤로 나눠 둔다
function withSchedules(done: number[], reviews: Record<number, Review>): Record<number, Review> {
  const next = { ...reviews };
  const t = today();
  for (const id of done) if (!next[id]) next[id] = { due: t + 1 + (id % 7), step: 0 };
  for (const key of Object.keys(next)) if (!done.includes(Number(key))) delete next[Number(key)];
  return next;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const [done, setDoneState] = useState<Set<number>>(new Set());
  const [misses, setMisses] = useState<Record<number, number>>({});
  const [reviews, setReviews] = useState<Record<number, Review>>({});
  const [study, setStudy] = useState<Study>(NO_STUDY);
  const [options, setOptions] = useState<Options>(DEFAULT_OPTIONS);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((json) => {
        if (!json) return;
        const saved = JSON.parse(json);
        const savedDone: number[] = Array.isArray(saved.done) ? saved.done : [];
        setDoneState(new Set(savedDone));
        if (saved.misses && typeof saved.misses === 'object') setMisses(saved.misses);
        setReviews(withSchedules(savedDone, saved.reviews && typeof saved.reviews === 'object' ? saved.reviews : {}));
        setStudy(readStudy(saved.study));
        setOptions(readOptions(saved));
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  // 불러오기가 끝난 뒤부터, 바뀔 때마다 통째로 저장한다 (최대 3,000개라 가볍다)
  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(KEY, JSON.stringify({ done: [...done], misses, reviews, study, ...options })).catch(() => {});
  }, [loaded, done, misses, reviews, study, options]);

  useEffect(() => {
    if (loaded) shareStateWithWorker(done, misses, options.lastBand);
  }, [loaded, done, misses, options.lastBand]);

  const setDone = useCallback((id: number, value: boolean) => {
    setDoneState((prev) => {
      if (prev.has(id) === value) return prev;
      const next = new Set(prev);
      if (value) next.add(id);
      else next.delete(id);
      return next;
    });
    setReviews((prev) => {
      if (value) return prev[id] ? prev : { ...prev, [id]: { due: today() + INTERVALS[0], step: 0 } };
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const remember = useCallback((id: number) => {
    setReviews((prev) => {
      const r = prev[id];
      const t = today();
      if (!r || r.due > t) return prev;
      const step = Math.min(r.step + 1, INTERVALS.length - 1);
      return { ...prev, [id]: { due: t + INTERVALS[step], step } };
    });
  }, []);

  const addMiss = useCallback((id: number) => {
    setMisses((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
  }, []);

  const goal = useRef(options.goal);
  goal.current = options.goal;
  const markStudied = useCallback((id: number) => {
    setStudy((prev) => {
      const t = today();
      const ids = prev.day === t ? prev.ids : [];
      if (ids.includes(id)) return prev;
      const next = [...ids, id];
      let { streak, streakDay } = prev;
      // 오늘 처음 목표를 채운 순간: 어제도 채웠으면 연속 +1, 아니면 1일째
      if (next.length >= goal.current && streakDay !== t) {
        streak = streakDay === t - 1 ? streak + 1 : 1;
        streakDay = t;
      }
      return { day: t, ids: next, streak, streakDay, log: { ...prev.log, [t]: next.length } };
    });
  }, []);

  const setOption = useCallback(<K extends keyof Options>(key: K, value: Options[K]) => {
    setOptions((prev) => ({ ...prev, [key]: value }));
  }, []);

  const exportProgress = useCallback(
    (): Progress => ({ done: [...done], misses, reviews, options, study }),
    [done, misses, reviews, options, study],
  );

  const importProgress = useCallback((p: Progress) => {
    setDoneState(new Set(p.done));
    setMisses(p.misses);
    setReviews(withSchedules(p.done, p.reviews));
    setStudy(readStudy(p.study));
    setOptions(readOptions(p.options));
  }, []);

  const value = useMemo(
    () => ({
      loaded,
      done,
      misses,
      reviews,
      study,
      options,
      setDone,
      remember,
      addMiss,
      markStudied,
      setOption,
      exportProgress,
      importProgress,
    }),
    [loaded, done, misses, reviews, study, options, setDone, remember, addMiss, markStudied, setOption, exportProgress, importProgress],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useStore must be used inside StoreProvider');
  return store;
}
