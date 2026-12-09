import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  type TextStyle,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fitFontSize } from '@/lib/fit';
import { useNav } from '@/lib/nav';
import { speak, stopSpeaking } from '@/lib/speak';
import { HARD_MIN, INTERVALS, today, useStore } from '@/lib/store';
import { fonts, useTheme, type Theme } from '@/lib/theme';
import { WORD_BY_ID, WORDS, type Band, type Gloss, type Sense, type Word } from '@/lib/words';

const NO_LIGATURES: TextStyle['fontVariant'] = ['no-common-ligatures', 'no-discretionary-ligatures'];

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// review: 외운 단어 전체, due: 오늘 다시 볼 날이 된 외운 단어(간격 복습), single: 단어 알림을 눌러 연 그 단어 한 장
export type StudyMode = 'band' | 'review' | 'due' | 'hard' | 'single';

export default function Study({
  band: bandProp,
  mode = 'band',
  wordId,
}: {
  band?: Band;
  mode?: StudyMode;
  wordId?: number;
}) {
  const t = useTheme();
  const { height, width } = useWindowDimensions();
  // 카드 너비의 약 1/3 이상 밀어야 넘어간다 (조금 밀다 놓으면 제자리로)
  const swipeDistance = Math.max(110, Math.min(width, 480) * 0.33);
  // 외운 단어를 다시 보는 모드: 버튼이 '계속 기억해요 / 잊어버렸어요'가 된다
  const review = mode === 'review' || mode === 'due';
  const band: Band | 0 = mode === 'band' ? (bandProp ?? 1) : 0;
  const { back, replace } = useNav();
  const { done, misses, reviews, options, setDone, remember, addMiss, markStudied, setOption } = useStore();

  // 구간 카드에서 실제로 답하면 그 구간을 '지금 공부 중인 구간'(퀴즈·알림 구간)으로 기억한다.
  // 열어보기만 해서는 바꾸지 않는다. 설정에서 직접 고를 수도 있다.
  const keepBand = () => {
    if (mode === 'band' && band && band !== options.lastBand) setOption('lastBand', band);
  };

  const buildDeck = () => {
    if (mode === 'single') return wordId && WORD_BY_ID.has(wordId) ? [wordId] : [];
    if (mode === 'due') {
      const t = today();
      return shuffle(WORDS.filter((w) => done.has(w.id) && (reviews[w.id]?.due ?? 0) <= t).map((w) => w.id));
    }
    if (mode === 'hard') {
      // 많이 헤맨 단어부터
      return WORDS.filter((w) => (misses[w.id] ?? 0) >= HARD_MIN)
        .sort((a, b) => (misses[b.id] ?? 0) - (misses[a.id] ?? 0))
        .map((w) => w.id);
    }
    const pool = review
      ? WORDS.filter((w) => done.has(w.id))
      : WORDS.filter((w) => w.band === band && (options.scope === 'all' || !done.has(w.id)));
    const ids = pool.map((w) => w.id);
    return options.order === 'shuffle' ? shuffle(ids) : ids;
  };

  const [deck, setDeck] = useState<number[]>(buildDeck);
  const [pos, setPos] = useState(0);
  const [hist, setHist] = useState<number[]>([]);
  const [flipped, setFlipped] = useState(false);
  const flip = useRef(new Animated.Value(0)).current;
  const drag = useRef(new Animated.Value(0)).current;

  useEffect(() => stopSpeaking, []);

  const current = pos < deck.length ? WORD_BY_ID.get(deck[pos]) : undefined;

  const showCard = (nextPos: number) => {
    flip.setValue(0);
    drag.setValue(0);
    setFlipped(false);
    setPos(nextPos);
  };

  const next = () => {
    setHist((h) => [...h, pos]);
    showCard(pos + 1);
  };

  // 알림 단어(한 장)에서 무엇을 눌렀는지: 끝난 화면에 결과로 보여준다
  const [singleResult, setSingleResult] = useState<'know' | 'again' | null>(null);

  const know = () => {
    if (!current) return;
    markStudied(current.id);
    keepBand();
    setDone(current.id, true);
    if (review) remember(current.id);
    if (mode === 'single') setSingleResult('know');
    next();
  };

  const again = () => {
    if (!current) return;
    markStudied(current.id);
    keepBand();
    addMiss(current.id);
    if (mode === 'single') {
      // 한 장뿐이라 뒤에 끼워 넣으면 같은 카드가 바로 다시 나온다. 기록만 하고 결과 화면으로 간다.
      setSingleResult('again');
    } else if (review) {
      setDone(current.id, false);
    } else {
      // 지금 위치에서 5~9장 뒤에 다시 끼워 넣는다
      const at = Math.min(deck.length, pos + 1 + 5 + Math.floor(Math.random() * 5));
      setDeck((d) => [...d.slice(0, at), current.id, ...d.slice(at)]);
    }
    next();
  };

  const skip = () => {
    if (current) next();
  };

  const prev = () => {
    if (!hist.length) return;
    showCard(hist[hist.length - 1]);
    setHist((h) => h.slice(0, -1));
  };

  const restart = () => {
    setDeck(buildDeck());
    setHist([]);
    showCard(0);
  };

  const toggleFlip = () => {
    const to = flipped ? 0 : 1;
    setFlipped(!flipped);
    Animated.timing(flip, {
      toValue: to,
      duration: 450,
      easing: Easing.bezier(0.2, 0.7, 0.2, 1),
      useNativeDriver: true,
    }).start();
  };

  // 스와이프 처리기는 한 번만 만들고, 최신 동작은 ref로 넘겨준다
  const actions = useRef({ know, again, swipeDistance });
  actions.current = { know, again, swipeDistance };
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderMove: (_, g) => drag.setValue(g.dx),
      onPanResponderRelease: (_, g) => {
        // 오른손 엄지로 넘기기 쉽게: 왼쪽 = 외웠어요, 오른쪽 = 다시 볼게요
        if (g.dx < -actions.current.swipeDistance) actions.current.know();
        else if (g.dx > actions.current.swipeDistance) actions.current.again();
        else Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start();
      },
      onPanResponderTerminate: () => Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start(),
      onPanResponderTerminationRequest: () => false,
    }),
  ).current;

  // 구간 학습은 구간 색, 어려운 단어는 단어마다 원래 구간 색, 복습은 기본 색
  const color =
    mode === 'band' ? t.band[band as Band] : mode !== 'review' && current ? t.band[current.band] : t.accent;
  const chipBg = mode === 'band' ? t.band[band as Band] : t.accent;
  const chipText = mode === 'band' ? t.onBand : t.onAccent;
  // 복습 3종(오늘의 복습·외운 단어 전체·어려운 단어)은 같은 단어들을 목록으로도 볼 수 있다
  const listFilter = ({ due: 'due', review: 'done', hard: 'hard' } as const)[mode as 'due' | 'review' | 'hard'];
  const chipLabel = { band: `${band}k`, review: '복습', due: '오늘의 복습', hard: '어려운 단어', single: '알림 단어' }[mode];
  const cardHeight = cardHeightFor(height);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={styles.wrap}>
        <View style={styles.top}>
          <Pressable
            onPress={back}
            style={[styles.iconBtn, { backgroundColor: t.surface, borderColor: t.line }]}
            accessibilityRole="button"
            accessibilityLabel="처음 화면으로"
          >
            <Text style={{ color: t.ink, fontSize: 14 }}>← 목록</Text>
          </Pressable>
          <Text style={[styles.count, { color: t.muted }]}>{current ? `${pos + 1} / ${deck.length}` : ''}</Text>
          <View style={[styles.chip, { backgroundColor: chipBg }]}>
            <Text style={[styles.chipText, { color: chipText }]}>{chipLabel}</Text>
          </View>
        </View>

        {current ? (
          <>
            <Animated.View
              {...pan.panHandlers}
              style={{
                height: cardHeight,
                transform: [
                  { translateX: drag },
                  { rotate: drag.interpolate({ inputRange: [-200, 200], outputRange: ['-8deg', '8deg'] }) },
                ],
              }}
            >
              <Pressable
                onPress={toggleFlip}
                style={{ flex: 1 }}
                // 웹에서는 버튼 안에 버튼(발음 듣기)을 둘 수 없어서 역할을 빼둔다
                accessibilityRole={Platform.OS === 'web' ? undefined : 'button'}
                accessibilityLabel={flipped ? '카드 앞면 보기' : '카드 뒤집기'}
              >
                <Face side="front" flip={flip} color={color} t={t} active={!flipped}>
                  {mode === 'hard' && (
                    <Text style={[styles.missMark, { color: t.muted }]}>{misses[current.id] ?? 0}번 헤맨 단어</Text>
                  )}
                  {options.front === 'en' ? (
                    <EnglishFront word={current} done={done.has(current.id)} t={t} width={width} />
                  ) : (
                    <KoreanFront word={current} done={done.has(current.id)} t={t} width={width} />
                  )}
                </Face>
                <Face side="back" flip={flip} color={color} t={t} active={flipped}>
                  {options.front === 'en' ? (
                    <EnglishBack word={current} t={t} width={width} />
                  ) : (
                    <KoreanBack word={current} t={t} width={width} />
                  )}
                </Face>
              </Pressable>
              {/* 밀고 있는 방향의 결과를 카드 위에 미리 보여준다 */}
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.swipeTag,
                  styles.swipeTagRight,
                  { backgroundColor: t.band[1], opacity: drag.interpolate({ inputRange: [-swipeDistance, -10], outputRange: [1, 0], extrapolate: 'clamp' }) },
                ]}
              >
                <Text style={[styles.swipeTagText, { color: t.onBand }]}>{review ? '계속 기억해요' : '외웠어요'} ✓</Text>
              </Animated.View>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.swipeTag,
                  styles.swipeTagLeft,
                  { backgroundColor: t.band[2], opacity: drag.interpolate({ inputRange: [10, swipeDistance], outputRange: [0, 1], extrapolate: 'clamp' }) },
                ]}
              >
                <Text style={[styles.swipeTagText, { color: t.onBand }]}>↺ {review ? '잊어버렸어요' : '다시 볼게요'}</Text>
              </Animated.View>
            </Animated.View>
            <Text style={[styles.swipeHint, { color: t.muted }]}>
              ← 밀면 {review ? '계속 기억해요' : '외웠어요'}   ·   밀면 {review ? '잊어버렸어요' : '다시 볼게요'} →
            </Text>

            <View style={styles.actions}>
              <Pressable
                onPress={again}
                style={[styles.big, { backgroundColor: t.surface, borderColor: t.line, borderWidth: 1 }]}
                accessibilityRole="button"
              >
                <Text style={[styles.bigText, { color: t.ink }]}>{review ? '잊어버렸어요' : '다시 볼게요'}</Text>
              </Pressable>
              <Pressable onPress={know} style={[styles.big, { backgroundColor: t.accent }]} accessibilityRole="button">
                <Text style={[styles.bigText, { color: t.onAccent }]}>{review ? '계속 기억해요' : '외웠어요'}</Text>
              </Pressable>
            </View>
            <View style={styles.nav}>
              <Pressable onPress={prev} hitSlop={8} accessibilityRole="button" disabled={!hist.length}>
                <Text style={[styles.navText, { color: t.muted, opacity: hist.length ? 1 : 0.4 }]}>이전 카드</Text>
              </Pressable>
              {listFilter && (
                <Pressable onPress={() => replace({ name: 'search', filter: listFilter })} hitSlop={8} accessibilityRole="button">
                  <Text style={[styles.navText, { color: t.muted }]}>목록으로 보기</Text>
                </Pressable>
              )}
              <Pressable onPress={skip} hitSlop={8} accessibilityRole="button">
                <Text style={[styles.navText, { color: t.muted }]}>건너뛰기</Text>
              </Pressable>
            </View>
          </>
        ) : mode === 'single' && deck.length > 0 ? (
          <SingleResult
            t={t}
            word={WORD_BY_ID.get(deck[0])!}
            result={singleResult}
            missCount={misses[deck[0]] ?? 0}
            continueBand={options.lastBand}
            onContinue={(b) => replace({ name: 'study', band: b })}
            onHome={back}
          />
        ) : (
          <Finished
            t={t}
            mode={mode}
            band={band}
            deckLength={deck.length}
            left={mode === 'band' ? WORDS.filter((w) => w.band === band && !done.has(w.id)).length : 0}
            onRestart={restart}
            onHome={back}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

function Face({
  side,
  flip,
  color,
  t,
  active,
  children,
}: {
  side: 'front' | 'back';
  flip: Animated.Value;
  color: string;
  t: Theme;
  active: boolean;
  children: ReactNode;
}) {
  const isFront = side === 'front';
  const rotateY = flip.interpolate({
    inputRange: [0, 1],
    outputRange: isFront ? ['0deg', '180deg'] : ['180deg', '360deg'],
  });
  // 일부 안드로이드에서 뒷면 숨김이 안 먹을 때를 대비해, 절반 지점에서 보이는 면을 바꾼다
  const opacity = flip.interpolate({
    inputRange: [0, 0.5, 0.501, 1],
    outputRange: isFront ? [1, 1, 0, 0] : [0, 0, 1, 1],
  });
  return (
    <Animated.View
      // 안 보이는 면의 버튼이 눌리지 않도록 보이는 면만 터치를 받는다
      pointerEvents={active ? 'box-none' : 'none'}
      style={[
        styles.face,
        {
          backgroundColor: t.surface,
          borderColor: t.line,
          shadowOpacity: t.dark ? 0.5 : 0.18,
          opacity,
          transform: [{ perspective: 1400 }, { rotateY }],
        },
      ]}
    >
      <View style={[styles.strip, { backgroundColor: color }]} />
      {children}
    </Animated.View>
  );
}

function SayButton({ label, text, t }: { label: string; text: string; t: Theme }) {
  return (
    <Pressable
      onPress={() => speak(text)}
      style={[styles.say, { borderColor: t.line }]}
      accessibilityRole="button"
      hitSlop={6}
    >
      <Text style={{ color: t.ink, fontSize: 14 }}>🔊 {label}</Text>
    </Pressable>
  );
}

function DoneMark({ t }: { t: Theme }) {
  return <Text style={[styles.doneMark, { color: t.band[1] }]}>외운 단어</Text>;
}

type CardProps = { word: Word; t: Theme; width: number };
const cardHeightFor = (height: number) => Math.max(330, Math.min(height * 0.58, 440));

// 카드 뒷면 내용이 카드보다 길면(뜻 3개에 단어 뜻까지 붙은 경우 등) 잘리지 않게 전체를 조금 줄여서 맞춘다
function FitBox({ children }: { children: ReactNode }) {
  const { height } = useWindowDimensions();
  // 카드 높이에서 위아래 여백(28×2)과 테두리(1×2)를 뺀 만큼이 내용이 쓸 수 있는 높이
  const max = cardHeightFor(height) - 58;
  const [scale, setScale] = useState(1);
  return (
    <View
      style={[styles.fitBox, { transform: [{ scale }] }]}
      onLayout={(e) => {
        const h = e.nativeEvent.layout.height;
        setScale(h > max ? max / h : 1);
      }}
    >
      {children}
    </View>
  );
}

// 예문 속 낯선 단어의 뜻: "lying 거짓말하는 것 · seat 자리"
function Glosses({ list, t, center }: { list?: Gloss[]; t: Theme; center?: boolean }) {
  if (!list?.length) return null;
  return (
    <Text style={[styles.gloss, { color: t.muted }, center && styles.glossCenter]}>
      {list.map(([en, ko], i) => (
        <Text key={i}>
          {i > 0 && '  ·  '}
          <Text style={[styles.glossEn, { color: t.ink }]}>{en}</Text> {ko}
        </Text>
      ))}
    </Text>
  );
}
const wordSize = (width: number) => Math.min(64, Math.max(40, width * 0.13));
// 카드 안에서 글자가 쓸 수 있는 너비: 화면(최대 480) - 바깥 여백 18×2 - 테두리 1×2 - 카드 안 여백 22×2
const cardTextWidth = (width: number) => Math.min(width, 480) - 82;
// 큰 영어 단어 크기: 기본 크기에서 시작해 카드 너비를 넘으면 줄인다
const bigWordSize = (text: string, size: number, maxWidth: number) => fitFontSize(text, size, maxWidth, fonts.serif, -1);
const meanSize = (width: number) => Math.min(32, Math.max(24, width * 0.07));

function EnglishFront({ word, done, t, width }: CardProps & { done: boolean }) {
  const size = bigWordSize(word.word, wordSize(width), cardTextWidth(width));
  return (
    <>
      {done && <DoneMark t={t} />}
      <Text
        style={[styles.word, { color: t.ink, fontSize: size, lineHeight: size * 1.35 }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.5}
      >
        {word.word}
      </Text>
      <SayButton label="발음 듣기" text={word.word} t={t} />
      <Text style={[styles.hint, { color: t.muted }]}>눌러서 뒤집기</Text>
    </>
  );
}

function KoreanFront({ word, done, t, width }: CardProps & { done: boolean }) {
  return (
    <>
      {done && <DoneMark t={t} />}
      <Text style={[styles.mean, { color: t.ink, fontSize: meanSize(width), lineHeight: meanSize(width) * 1.35 }]}>
        {word.meaning}
      </Text>
      <Text style={[styles.hint, { color: t.muted }]}>눌러서 영어 보기</Text>
    </>
  );
}

// 뜻이 여러 개인 단어: 뜻마다 예문과 한글 뜻. 예문을 누르면 읽어준다.
function Senses({ senses, t }: { senses: Sense[]; t: Theme }) {
  return (
    <View style={styles.senses}>
      {senses.map((s, i) => (
        <View key={i} style={[styles.sense, i > 0 && { borderTopWidth: 1, borderTopColor: t.line }]}>
          <View style={styles.senseHead}>
            <Text style={[styles.senseNo, { color: t.muted }]}>{'①②③'[i]}</Text>
            <Text style={[styles.senseMean, { color: t.ink }]}>{s.meaning}</Text>
          </View>
          <Pressable
            onPress={() => speak(s.example)}
            accessibilityRole="button"
            accessibilityLabel={`예문 듣기: ${s.example}`}
            hitSlop={4}
          >
            <Text style={[styles.senseEx, { color: t.ink }]}>
              {s.example} <Text style={styles.senseSay}>🔊</Text>
            </Text>
          </Pressable>
          <Text style={[styles.senseKo, { color: t.muted }]}>{s.exampleKo}</Text>
          <Glosses list={s.glosses} t={t} />
        </View>
      ))}
    </View>
  );
}

function EnglishBack({ word, t, width }: CardProps) {
  if (word.senses) {
    return (
      <FitBox>
        <Text style={[styles.wSmall, { color: t.muted }]}>{word.word}</Text>
        <Senses senses={word.senses} t={t} />
      </FitBox>
    );
  }
  return (
    <FitBox>
      <Text style={[styles.wSmall, { color: t.muted }]}>{word.word}</Text>
      <Text style={[styles.mean, { color: t.ink, fontSize: meanSize(width), lineHeight: meanSize(width) * 1.35 }]}>
        {word.meaning}
      </Text>
      <Text style={[styles.ex, { color: t.ink }]}>{word.example}</Text>
      <Text style={[styles.exKo, { color: t.muted }]}>{word.exampleKo}</Text>
      <Glosses list={word.glosses} t={t} center />
      <SayButton label="예문 듣기" text={word.example} t={t} />
    </FitBox>
  );
}

function KoreanBack({ word, t, width }: CardProps) {
  // 뜻이 여러 개면 뜻·예문이 길어지므로 단어를 작게 하고 발음 버튼을 단어 옆에 붙인다
  // 🔊 표시(약 30px)가 단어 옆에 붙으므로 그만큼 뺀다
  const small = bigWordSize(word.word, 34, cardTextWidth(width) - 30);
  if (word.senses) {
    return (
      <FitBox>
        <Pressable onPress={() => speak(word.word)} accessibilityRole="button" accessibilityLabel="발음 듣기" hitSlop={6}>
          <Text
            style={[styles.word, { color: t.ink, fontSize: small, lineHeight: small * 1.3 }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.5}
          >
            {word.word} <Text style={{ fontSize: 16 }}>🔊</Text>
          </Text>
        </Pressable>
        <Senses senses={word.senses} t={t} />
      </FitBox>
    );
  }
  const size = bigWordSize(word.word, Math.min(54, Math.max(36, width * 0.11)), cardTextWidth(width));
  return (
    <FitBox>
      <Text
        style={[styles.word, { color: t.ink, fontSize: size, lineHeight: size * 1.35 }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.5}
      >
        {word.word}
      </Text>
      <Text style={[styles.mean, { color: t.muted, fontSize: 20, lineHeight: 27, marginTop: 8, marginBottom: 18 }]}>
        {word.meaning}
      </Text>
      <Text style={[styles.ex, { color: t.ink }]}>{word.example}</Text>
      <Text style={[styles.exKo, { color: t.muted }]}>{word.exampleKo}</Text>
      <Glosses list={word.glosses} t={t} center />
      <SayButton label="발음 듣기" text={word.word} t={t} />
    </FitBox>
  );
}

// 알림 단어 카드에서 버튼을 누른 뒤: 무엇이 저장됐는지 보여주고 이어서 공부할 곳을 고르게 한다
function SingleResult({
  t,
  word,
  result,
  missCount,
  continueBand,
  onContinue,
  onHome,
}: {
  t: Theme;
  word: Word;
  result: 'know' | 'again' | null;
  missCount: number;
  continueBand: Band;
  onContinue: (band: Band) => void;
  onHome: () => void;
}) {
  const { width } = useWindowDimensions();
  // 결과 화면은 카드가 아니라 화면 여백(18×2)과 안쪽 여백(10×2)만 뺀 너비를 쓴다
  const resultSize = bigWordSize(word.word, 40, Math.min(width, 480) - 56);
  const title =
    result === 'know' ? '외운 단어로 저장했어요' : result === 'again' ? '다시 볼 단어로 기록했어요' : '다음에 다시 만나요';
  const note =
    result === 'know'
      ? '이제 알림과 카드에 잘 나오지 않아요.'
      : result === 'again'
        ? `지금까지 ${missCount}번 헤맸어요. 알림에 더 자주 나와요.`
        : '외운 단어로 저장하지 않았어요.';
  return (
    <View style={styles.empty}>
      <Text style={[styles.emptyTitle, { color: t.ink }]}>{title}</Text>
      <Text style={[styles.resultWord, { color: t.band[word.band], fontSize: resultSize, lineHeight: resultSize * 1.35 }]}>
        {word.word}
      </Text>
      <Text style={[styles.emptyBody, { color: t.muted, marginBottom: 6 }]}>{word.meaning}</Text>
      <Text style={[styles.emptyBody, { color: t.muted }]}>{note}</Text>
      <Pressable
        onPress={() => onContinue(continueBand)}
        style={[styles.big, { backgroundColor: t.accent, alignSelf: 'stretch', flex: 0 }]}
        accessibilityRole="button"
      >
        <Text style={[styles.bigText, { color: t.onAccent }]}>{continueBand}k 이어서 공부하기</Text>
      </Pressable>
      <Pressable
        onPress={onHome}
        style={[styles.big, { borderColor: t.line, borderWidth: 1, alignSelf: 'stretch', flex: 0, marginTop: 10 }]}
        accessibilityRole="button"
      >
        <Text style={[styles.bigText, { color: t.ink }]}>처음 화면으로</Text>
      </Pressable>
    </View>
  );
}

function Finished({
  t,
  mode,
  band,
  deckLength,
  left,
  onRestart,
  onHome,
}: {
  t: Theme;
  mode: StudyMode;
  band: Band | 0;
  deckLength: number;
  left: number;
  onRestart: () => void;
  onHome: () => void;
}) {
  const empty = {
    band: [`${band}k 완료`, "이 구간 1,000단어를 모두 외웠어요.\n'보여줄 단어'를 전체로 바꾸면 다시 볼 수 있어요."],
    review: ['아직 외운 단어가 없어요', "카드에서 '외웠어요'를 누른 단어가 여기 모입니다."],
    due: ['오늘 복습할 단어가 없어요', `외운 단어는 ${INTERVALS.slice(0, 4).join('일 · ')}일 뒤에 다시 나와요.`],
    hard: ['어려운 단어가 없어요', `'다시 볼게요'를 ${HARD_MIN}번 이상 누른 단어가 여기 모입니다.`],
    single: ['단어를 찾지 못했어요', '처음 화면에서 공부를 이어가세요.'],
  }[mode];
  const lap = {
    band: `남은 단어 ${left.toLocaleString()}개`,
    review: '외운 단어를 모두 훑어봤어요.',
    due: '오늘 복습을 마쳤어요. 기억한 단어는 더 긴 간격 뒤에 다시 나와요.',
    hard: '어려운 단어를 모두 훑어봤어요.',
    single: '다음 알림에서 또 만나요.',
  }[mode];
  const [title, body] = deckLength === 0 ? empty : ['한 바퀴 끝', lap];
  const canContinue = deckLength > 0 && left > 0 && mode === 'band';
  return (
    <View style={styles.empty}>
      <Text style={[styles.emptyTitle, { color: t.ink }]}>{title}</Text>
      <Text style={[styles.emptyBody, { color: t.muted }]}>{body}</Text>
      <Pressable
        onPress={canContinue ? onRestart : onHome}
        style={[styles.big, { backgroundColor: t.accent, alignSelf: 'stretch', flex: 0 }]}
        accessibilityRole="button"
      >
        <Text style={[styles.bigText, { color: t.onAccent }]}>{canContinue ? '남은 단어 다시 보기' : '처음 화면으로'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, paddingHorizontal: 18, paddingTop: 20, maxWidth: 480, width: '100%', alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14 },
  iconBtn: { borderWidth: 1, borderRadius: 12, minWidth: 44, height: 44, paddingHorizontal: 12, justifyContent: 'center' },
  count: { fontSize: 14, fontVariant: ['tabular-nums'] },
  chip: { paddingVertical: 4, paddingHorizontal: 9, borderRadius: 999 },
  chipText: { fontSize: 12, fontWeight: '700' },
  missMark: { position: 'absolute', top: 18, left: 22, fontSize: 12, fontWeight: '700' },
  face: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backfaceVisibility: 'hidden',
    borderWidth: 1,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 28,
    paddingHorizontal: 22,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowRadius: 20,
    elevation: 3,
  },
  strip: { position: 'absolute', left: 0, top: 22, bottom: 22, width: 5, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  doneMark: { position: 'absolute', top: 18, right: 18, fontSize: 12, fontWeight: '700' },
  // 영어 글자는 합자(fi, ff 등이 한 글자로 붙는 것)를 꺼서 철자가 그대로 보이게 한다
  word: { fontFamily: fonts.serif, letterSpacing: -1, textAlign: 'center', fontVariant: NO_LIGATURES },
  wSmall: { fontFamily: fonts.serifSemi, fontSize: 22, textAlign: 'center', fontVariant: NO_LIGATURES },
  mean: { fontWeight: '700', textAlign: 'center', marginTop: 10, marginBottom: 22 },
  ex: { fontFamily: fonts.serifSemi, fontSize: 19, lineHeight: 28, textAlign: 'center', maxWidth: 320, fontVariant: NO_LIGATURES },
  exKo: { fontSize: 15, lineHeight: 22, textAlign: 'center', marginTop: 6, maxWidth: 320 },
  say: { marginTop: 18, borderWidth: 1, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 16 },
  hint: { position: 'absolute', bottom: 20, fontSize: 12 },
  swipeTag: { position: 'absolute', top: 22, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999 },
  swipeTagLeft: { left: 22, transform: [{ rotate: '-8deg' }] },
  swipeTagRight: { right: 22, transform: [{ rotate: '8deg' }] },
  swipeTagText: { fontSize: 14, fontWeight: '700' },
  swipeHint: { fontSize: 12, textAlign: 'center', marginTop: 12 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 10 },
  big: { flex: 1, borderRadius: 16, paddingVertical: 17, paddingHorizontal: 10, alignItems: 'center' },
  bigText: { fontSize: 16, fontWeight: '700' },
  nav: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingHorizontal: 8 },
  navText: { fontSize: 13, paddingVertical: 8 },
  empty: { alignItems: 'center', paddingVertical: 60, paddingHorizontal: 10 },
  emptyTitle: { fontFamily: fonts.serif, fontSize: 30, marginBottom: 10, textAlign: 'center' },
  emptyBody: { fontSize: 15, lineHeight: 24, marginBottom: 22, textAlign: 'center' },
  senses: { alignSelf: 'stretch', marginTop: 12 },
  sense: { paddingVertical: 8 },
  senseHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  senseNo: { fontSize: 15, lineHeight: 22 },
  senseMean: { fontSize: 18, lineHeight: 24, fontWeight: '700', flexShrink: 1 },
  senseEx: { fontFamily: fonts.serifSemi, fontSize: 17, lineHeight: 24, marginTop: 4, fontVariant: NO_LIGATURES },
  senseSay: { fontSize: 13 },
  senseKo: { fontSize: 13, lineHeight: 19, marginTop: 2 },
  fitBox: { alignSelf: 'stretch', alignItems: 'center' },
  gloss: { fontSize: 12, lineHeight: 17, marginTop: 3 },
  glossCenter: { textAlign: 'center', maxWidth: 320, marginTop: 6 },
  glossEn: { fontWeight: '700' },
  resultWord: { fontFamily: fonts.serif, fontSize: 40, lineHeight: 54, marginTop: 6, fontVariant: NO_LIGATURES },
});
