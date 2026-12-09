import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ImportProgressModal, useExportProgress } from '@/components/Backup';
import { Group, Row, SectionTitle } from '@/components/List';
import { PushToggle } from '@/components/PushToggle';
import { Seg } from '@/components/Seg';
import { useNav } from '@/lib/nav';
import { pushSupported } from '@/lib/push';
import { GOALS, useStore, type Goal } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { BANDS, type Band } from '@/lib/words';

// 홈 화면 오른쪽 위 톱니바퀴로 들어오는 설정 화면: 학습 설정과 백업
export default function Settings() {
  const t = useTheme();
  const { options, setOption } = useStore();
  const { back } = useNav();
  const exportProgress = useExportProgress();
  const [importing, setImporting] = useState(false);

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
          <Text style={[styles.title, { color: t.ink }]}>설정</Text>
          <View style={{ minWidth: 44 }} />
        </View>

        <SectionTitle t={t}>학습 설정</SectionTitle>
        <Group t={t}>
          <Row t={t} label="하루 목표" hint="하루에 공부할 단어 수">
            <Seg
              value={String(options.goal)}
              onChange={(v) => setOption('goal', Number(v) as Goal)}
              items={GOALS.map((g) => ({ value: String(g), label: String(g) }))}
            />
          </Row>
          <Row t={t} label="보여줄 단어">
            <Seg
              value={options.scope}
              onChange={(v) => setOption('scope', v)}
              items={[
                { value: 'left', label: '안 외운 것' },
                { value: 'all', label: '전체' },
              ]}
            />
          </Row>
          <Row t={t} label="순서">
            <Seg
              value={options.order}
              onChange={(v) => setOption('order', v)}
              items={[
                { value: 'shuffle', label: '섞기' },
                { value: 'abc', label: '알파벳순' },
              ]}
            />
          </Row>
          <Row t={t} label="먼저 보여줄 면">
            <Seg
              value={options.front}
              onChange={(v) => setOption('front', v)}
              items={[
                { value: 'en', label: '영어' },
                { value: 'ko', label: '한글 뜻' },
              ]}
            />
          </Row>
          <Row t={t} label="퀴즈·알림 구간" hint="퀴즈와 단어 알림에 나올 단어">
            <Seg
              value={String(options.lastBand)}
              onChange={(v) => setOption('lastBand', Number(v) as Band)}
              items={BANDS.map(({ band }) => ({ value: String(band), label: `${band}k` }))}
            />
          </Row>
          {pushSupported() && (
            <Row t={t} label="단어 알림" hint="9시~22시 매 정각">
              <PushToggle />
            </Row>
          )}
        </Group>

        <SectionTitle t={t}>백업</SectionTitle>
        <Group t={t}>
          <Row t={t} label="진도 내보내기" hint="코드로 만들어 카카오톡·메모에 보관" onPress={exportProgress} />
          <Row t={t} label="진도 불러오기" onPress={() => setImporting(true)} />
        </Group>
        <ImportProgressModal visible={importing} onClose={() => setImporting(false)} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 40, maxWidth: 480, width: '100%', alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  iconBtn: { borderWidth: 1, borderRadius: 12, minWidth: 44, height: 44, paddingHorizontal: 12, justifyContent: 'center' },
  title: { fontSize: 17, lineHeight: 24, fontWeight: '700' },
});
