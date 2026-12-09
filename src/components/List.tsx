import { Children, Fragment, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { type Theme } from '@/lib/theme';

// 홈·설정 화면이 함께 쓰는 목록 모양: 제목(SectionTitle) 아래 여러 줄(Row)을 한 상자(Group)에 담는다

export function SectionTitle({ t, children }: { t: Theme; children: string }) {
  return <Text style={[styles.section, { color: t.muted }]}>{children}</Text>;
}

// 여러 줄을 한 상자에 담고, 줄 사이에 가는 선을 넣는다
export function Group({ t, children }: { t: Theme; children: ReactNode }) {
  // toArray는 조건부로 빠진 줄(false)을 걸러 준다
  return (
    <View style={[styles.group, { backgroundColor: t.surface, borderColor: t.line }]}>
      {Children.toArray(children).map((child, i) => (
        <Fragment key={i}>
          {i > 0 && <View style={[styles.sep, { backgroundColor: t.line }]} />}
          {child}
        </Fragment>
      ))}
    </View>
  );
}

export function Row({
  t,
  label,
  hint,
  count,
  onPress,
  children,
}: {
  t: Theme;
  label: string;
  hint?: string;
  count?: number;
  onPress?: () => void;
  children?: ReactNode;
}) {
  const body = (
    <>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, { color: t.ink }]}>{label}</Text>
        {hint && <Text style={[styles.rowHint, { color: t.muted }]}>{hint}</Text>}
      </View>
      {children}
      {count !== undefined && <Text style={[styles.rowCount, { color: t.muted }]}>{count.toLocaleString()}개</Text>}
      {onPress && <Text style={[styles.chevron, { color: t.muted }]}>›</Text>}
    </>
  );
  if (!onPress) return <View style={styles.row}>{body}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: t.bg }]}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { fontSize: 13, lineHeight: 18, fontWeight: '700', marginTop: 28, marginBottom: 8, marginLeft: 4 },
  group: { borderWidth: 1, borderRadius: 18, overflow: 'hidden' },
  sep: { height: 1, marginLeft: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingVertical: 10, paddingHorizontal: 16 },
  rowLabel: { fontSize: 15, lineHeight: 21 },
  rowHint: { fontSize: 12, lineHeight: 16, marginTop: 2 },
  rowCount: { fontSize: 14, lineHeight: 20, fontVariant: ['tabular-nums'] },
  chevron: { fontSize: 20, lineHeight: 22, marginLeft: -4 },
});
