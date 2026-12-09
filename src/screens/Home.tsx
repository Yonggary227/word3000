import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GearIcon } from '@/components/GearIcon';
import { Group, Row, SectionTitle } from '@/components/List';
import { useNav } from '@/lib/nav';
import { HARD_MIN, today, useStore } from '@/lib/store';
import { fonts, useTheme } from '@/lib/theme';
import { BANDS, WORDS } from '@/lib/words';

// public/index.html의 미리 그린 첫 화면(#boot)이 이 화면과 같은 모양이다. 바꿀 때 함께 바꾼다.
// (scripts/qa/boot-match.mjs로 두 화면의 글자 위치가 같은지 확인할 수 있다)
export default function Home() {
  const t = useTheme();
  const { done, misses, reviews } = useStore();
  const { push } = useNav();
  const hardCount = Object.values(misses).filter((n) => n >= HARD_MIN).length;
  const t0 = today();
  const dueCount = [...done].filter((id) => (reviews[id]?.due ?? 0) <= t0).length;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={styles.wrap}>
        <View style={styles.head}>
          <Text style={[styles.title, { color: t.ink }]}>단어 3000</Text>
          <Pressable
            onPress={() => push({ name: 'settings' })}
            accessibilityRole="button"
            accessibilityLabel="설정"
            hitSlop={6}
            style={({ pressed }) => [
              styles.gear,
              { backgroundColor: t.surface, borderColor: t.line, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <GearIcon color={t.ink} hole={t.surface} />
          </Pressable>
        </View>
        <Text style={[styles.sub, { color: t.muted }]}>가장 자주 쓰이는 영어 단어 3,000개</Text>

        <View style={{ gap: 10 }}>
          {BANDS.map(({ band, name }) => {
            const all = WORDS.filter((w) => w.band === band);
            const d = all.filter((w) => done.has(w.id)).length;
            const p = Math.round((d / all.length) * 100);
            const color = t.band[band];
            return (
              <Pressable
                key={band}
                onPress={() => push({ name: 'study', band })}
                accessibilityRole="button"
                accessibilityLabel={`${band}k ${name} 시작, ${d}개 외움`}
                style={({ pressed }) => [
                  styles.band,
                  { backgroundColor: t.surface, borderColor: t.line, opacity: pressed ? 0.8 : 1 },
                ]}
              >
                <Text style={[styles.k, { color }]}>{band}k</Text>
                <View style={{ flex: 1 }}>
                  <View style={styles.bandTop}>
                    <Text style={[styles.name, { color: t.ink }]}>{name}</Text>
                    <Text style={[styles.progress, { color: t.muted }]}>
                      {d.toLocaleString()} / {all.length.toLocaleString()}
                    </Text>
                  </View>
                  <View style={[styles.bar, { backgroundColor: t.line }]}>
                    <View style={[styles.barFill, { width: `${p}%`, backgroundColor: color }]} />
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>

        <SectionTitle t={t}>복습</SectionTitle>
        <Group t={t}>
          <Row
            t={t}
            label="오늘의 복습"
            hint="외운 단어를 잊을 때쯤 다시 보기"
            count={dueCount}
            onPress={() => push({ name: 'study', mode: 'due' })}
          />
          <Row t={t} label="외운 단어 전체" count={done.size} onPress={() => push({ name: 'study', mode: 'review' })} />
          <Row
            t={t}
            label="어려운 단어 복습"
            hint={`${HARD_MIN}번 이상 헤맨 단어`}
            count={hardCount}
            onPress={() => push({ name: 'study', mode: 'hard' })}
          />
          <Row t={t} label="단어 찾기" onPress={() => push({ name: 'search' })} />
        </Group>

        <Text style={[styles.note, { color: t.muted }]}>출처: Paul Nation BNC/COCA 1k~3k</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 40, maxWidth: 480, width: '100%', alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  title: { fontFamily: fonts.serif, fontSize: 40, lineHeight: 46, letterSpacing: -0.8 },
  gear: { width: 44, height: 44, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  sub: { fontSize: 14, lineHeight: 20, marginTop: 4, marginBottom: 24 },
  band: { flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: 1, borderRadius: 18, padding: 16 },
  k: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, width: 48 },
  bandTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontWeight: '700', fontSize: 16, lineHeight: 22 },
  progress: { fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
  bar: { height: 6, borderRadius: 3, marginTop: 10, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  note: { fontSize: 12, lineHeight: 18, marginTop: 24, textAlign: 'center' },
});
