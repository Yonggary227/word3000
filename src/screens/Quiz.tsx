import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type TextStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fitFontSize } from '@/lib/fit';
import { useNav } from '@/lib/nav';
import { speak, stopSpeaking } from '@/lib/speak';
import { useStore } from '@/lib/store';
import { fonts, useTheme } from '@/lib/theme';
import { WORDS, type Band, type Word } from '@/lib/words';

const QUESTIONS = 10;
const NO_LIGATURES: TextStyle['fontVariant'] = ['no-common-ligatures', 'no-discretionary-ligatures'];

type Question = { word: Word; choices: Word[] };

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 지금 공부 중인 구간에서 10문제를 뽑는다. 안 외운 단어가 3배 잘 나오고, 헤맨 횟수가 많을수록 더 잘 나온다.
// 보기 4개는 같은 구간의 다른 단어 뜻 3개 + 정답.
function buildQuiz(band: Band, done: Set<number>, misses: Record<number, number>): Question[] {
  const pool = WORDS.filter((w) => w.band === band);
  const weight = (w: Word) => (done.has(w.id) ? 1 : 3) + Math.min(misses[w.id] ?? 0, 5);
  const rest = [...pool];
  const picked: Word[] = [];
  while (picked.length < QUESTIONS && rest.length) {
    let r = Math.random() * rest.reduce((sum, w) => sum + weight(w), 0);
    let i = 0;
    for (; i < rest.length - 1; i++) {
      r -= weight(rest[i]);
      if (r <= 0) break;
    }
    picked.push(rest.splice(i, 1)[0]);
  }
  return picked.map((word) => {
    const choices = [word];
    while (choices.length < 4) {
      const c = pool[Math.floor(Math.random() * pool.length)];
      if (!choices.some((x) => x.id === c.id || x.meaning === c.meaning)) choices.push(c);
    }
    return { word, choices: shuffle(choices) };
  });
}

// 뜻 맞히기 퀴즈: 영어 단어를 보고 뜻 4개 중 하나를 고른다. 10문제 한 판.
// 푼 단어는 오늘 공부한 단어로 세고, 틀린 단어는 헤맨 횟수에 더한다(외운 단어로 바꾸지는 않는다).
export default function Quiz() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { back, replace } = useNav();
  const { done, misses, options, addMiss, markStudied } = useStore();
  const [questions] = useState(() => buildQuiz(options.lastBand, done, misses));
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [wrong, setWrong] = useState<Word[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      stopSpeaking();
    },
    [],
  );

  const q = questions[index];
  const next = () => {
    setPicked(null);
    setIndex((i) => i + 1);
  };

  const choose = (choice: Word) => {
    if (!q || picked !== null) return;
    setPicked(choice.id);
    markStudied(q.word.id);
    if (choice.id === q.word.id) {
      // 맞히면 잠깐 초록색을 보여주고 저절로 다음 문제로
      timer.current = setTimeout(next, 700);
    } else {
      addMiss(q.word.id);
      setWrong((w) => [...w, q.word]);
    }
  };

  const wordSize = q ? fitFontSize(q.word.word, 44, Math.min(width, 480) - 84, fonts.serif, -1) : 44;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={styles.wrap}>
        <View style={styles.top}>
          <Pressable
            onPress={back}
            style={[styles.iconBtn, { backgroundColor: t.surface, borderColor: t.line }]}
            accessibilityRole="button"
            accessibilityLabel="처음 화면으로"
          >
            <Text style={{ color: t.ink, fontSize: 14 }}>← 처음</Text>
          </Pressable>
          <Text style={[styles.count, { color: t.muted }]}>{q ? `${index + 1} / ${questions.length}` : ''}</Text>
          <View style={[styles.chip, { backgroundColor: t.accent }]}>
            <Text style={[styles.chipText, { color: t.onAccent }]}>{options.lastBand}k 퀴즈</Text>
          </View>
        </View>

        {q ? (
          <>
            <View style={[styles.question, { backgroundColor: t.surface, borderColor: t.line }]}>
              <View style={[styles.strip, { backgroundColor: t.band[q.word.band] }]} />
              <Text style={[styles.word, { color: t.ink, fontSize: wordSize, lineHeight: wordSize * 1.35 }]} numberOfLines={1}>
                {q.word.word}
              </Text>
              <Pressable
                onPress={() => speak(q.word.word)}
                style={[styles.say, { borderColor: t.line }]}
                accessibilityRole="button"
                hitSlop={6}
              >
                <Text style={{ color: t.ink, fontSize: 14 }}>🔊 발음 듣기</Text>
              </Pressable>
            </View>

            <View style={styles.choices}>
              {q.choices.map((c) => {
                const isAnswer = c.id === q.word.id;
                const isPicked = c.id === picked;
                // 고른 뒤: 정답은 초록, 잘못 고른 보기는 빨강, 나머지는 흐리게
                const color = picked === null ? null : isAnswer ? t.band[1] : isPicked ? t.band[3] : null;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => choose(c)}
                    disabled={picked !== null}
                    accessibilityRole="button"
                    style={[
                      styles.choice,
                      { backgroundColor: color ?? t.surface, borderColor: color ?? t.line },
                      picked !== null && !color && { opacity: 0.45 },
                    ]}
                  >
                    <Text style={[styles.choiceText, { color: color ? t.onBand : t.ink }]}>{c.meaning}</Text>
                  </Pressable>
                );
              })}
            </View>

            {picked !== null && picked !== q.word.id && (
              <Pressable onPress={next} style={[styles.big, { backgroundColor: t.accent }]} accessibilityRole="button">
                <Text style={[styles.bigText, { color: t.onAccent }]}>
                  {index + 1 < questions.length ? '다음 문제' : '결과 보기'}
                </Text>
              </Pressable>
            )}
          </>
        ) : (
          <View style={styles.result}>
            <Text style={[styles.score, { color: t.ink }]}>
              {questions.length - wrong.length} / {questions.length}
            </Text>
            <Text style={[styles.resultNote, { color: t.muted }]}>
              {wrong.length === 0 ? '모두 맞혔어요!' : '틀린 단어는 헤맨 횟수에 기록했어요.'}
            </Text>
            {wrong.length > 0 && (
              <View style={[styles.wrongList, { backgroundColor: t.surface, borderColor: t.line }]}>
                {wrong.map((w, i) => (
                  <View key={w.id} style={[styles.wrongRow, i > 0 && { borderTopWidth: 1, borderTopColor: t.line }]}>
                    <Text style={[styles.wrongWord, { color: t.ink }]}>{w.word}</Text>
                    <Text style={[styles.wrongMeaning, { color: t.muted }]}>{w.meaning}</Text>
                  </View>
                ))}
              </View>
            )}
            <Pressable
              onPress={() => replace({ name: 'quiz' })}
              style={[styles.big, { backgroundColor: t.accent }]}
              accessibilityRole="button"
            >
              <Text style={[styles.bigText, { color: t.onAccent }]}>한 판 더</Text>
            </Pressable>
            <Pressable
              onPress={back}
              style={[styles.big, { borderColor: t.line, borderWidth: 1, marginTop: 10 }]}
              accessibilityRole="button"
            >
              <Text style={[styles.bigText, { color: t.ink }]}>처음 화면으로</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 32, maxWidth: 480, width: '100%', alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14 },
  iconBtn: { borderWidth: 1, borderRadius: 12, minWidth: 44, height: 44, paddingHorizontal: 12, justifyContent: 'center' },
  count: { fontSize: 14, fontVariant: ['tabular-nums'] },
  chip: { paddingVertical: 4, paddingHorizontal: 9, borderRadius: 999 },
  chipText: { fontSize: 12, fontWeight: '700' },
  question: {
    borderWidth: 1,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
    paddingHorizontal: 22,
    minHeight: 190,
  },
  strip: { position: 'absolute', left: 0, top: 22, bottom: 22, width: 5, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  word: { fontFamily: fonts.serif, letterSpacing: -1, textAlign: 'center', fontVariant: NO_LIGATURES },
  say: { marginTop: 14, borderWidth: 1, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 16 },
  choices: { gap: 10, marginTop: 16 },
  choice: { borderWidth: 1, borderRadius: 16, minHeight: 58, paddingVertical: 14, paddingHorizontal: 16, justifyContent: 'center' },
  choiceText: { fontSize: 16, lineHeight: 22, fontWeight: '600', textAlign: 'center' },
  big: { borderRadius: 16, paddingVertical: 17, paddingHorizontal: 10, alignItems: 'center', alignSelf: 'stretch', marginTop: 16 },
  bigText: { fontSize: 16, fontWeight: '700' },
  result: { alignItems: 'center', paddingTop: 36 },
  score: { fontFamily: fonts.serif, fontSize: 56, lineHeight: 70 },
  resultNote: { fontSize: 15, lineHeight: 22, marginTop: 4, marginBottom: 8, textAlign: 'center' },
  wrongList: { alignSelf: 'stretch', borderWidth: 1, borderRadius: 16, marginTop: 10 },
  wrongRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10, paddingVertical: 10, paddingHorizontal: 14 },
  wrongWord: { fontSize: 16, fontWeight: '700' },
  wrongMeaning: { fontSize: 13, flex: 1 },
});
