import { useState } from 'react';
import { Alert, Modal, Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { decodeProgress, encodeProgress } from '@/lib/backup';
import { useStore } from '@/lib/store';
import { useTheme } from '@/lib/theme';

function tell(message: string) {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert('', message);
}

function ask(message: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(message));
  return new Promise((resolve) =>
    Alert.alert('', message, [
      { text: '취소', style: 'cancel', onPress: () => resolve(false) },
      { text: '바꾸기', style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

// 진도 내보내기: 공유 창(카카오톡, 메모 등)을 열고, 안 되면 클립보드에 복사한다
export function useExportProgress() {
  const { exportProgress } = useStore();
  return async () => {
    const code = await encodeProgress(exportProgress());
    try {
      const result = await Share.share({ message: code });
      if (result.action === Share.dismissedAction) return;
    } catch (e) {
      // 사용자가 공유 창을 닫은 경우
      if (e instanceof Error && e.name === 'AbortError') return;
      try {
        await navigator.clipboard.writeText(code);
        tell('진도 코드를 복사했어요.\n카카오톡 나와의 채팅이나 메모에 붙여 넣어 보관하세요.');
      } catch {
        tell('진도 코드를 만들지 못했어요. 다시 시도해 주세요.');
      }
    }
  };
}

// 진도 불러오기: 보관해 둔 코드를 붙여 넣으면 지금 진도를 그 코드의 진도로 바꾼다
export function ImportProgressModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const { done, importProgress } = useStore();
  const [code, setCode] = useState('');

  const load = async () => {
    let decoded;
    try {
      decoded = await decodeProgress(code);
    } catch {
      tell('진도 코드가 아니에요. "단어3000:"으로 시작하는 코드 전체를 붙여 넣어 주세요.');
      return;
    }
    const { progress, savedAt } = decoded;
    const when = savedAt ? new Date(savedAt).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }) : '';
    const ok = await ask(
      `지금 진도(외운 단어 ${done.size.toLocaleString()}개)를\n` +
        `${when ? when + '에 저장한 ' : ''}진도(외운 단어 ${progress.done.length.toLocaleString()}개)로 바꿀까요?\n` +
        '지금 진도는 사라져요.',
    );
    if (!ok) return;
    importProgress(progress);
    setCode('');
    onClose();
    tell('진도를 불러왔어요.');
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={styles.wrap}>
          <View style={styles.head}>
            <Text style={[styles.title, { color: t.ink }]}>진도 불러오기</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
              <Text style={{ color: t.ink, fontSize: 16, fontWeight: '700' }}>닫기</Text>
            </Pressable>
          </View>
          <Text style={[styles.body, { color: t.muted }]}>
            '진도 내보내기'로 보관해 둔 코드를 붙여 넣으세요. 지금 진도는 코드의 진도로 바뀌어요.
          </Text>
          <TextInput
            value={code}
            onChangeText={setCode}
            placeholder="단어3000:..."
            placeholderTextColor={t.muted}
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.input, { backgroundColor: t.surface, borderColor: t.line, color: t.ink }]}
          />
          <Pressable
            onPress={load}
            disabled={!code.trim()}
            accessibilityRole="button"
            style={[styles.button, { backgroundColor: t.accent, opacity: code.trim() ? 1 : 0.4 }]}
          >
            <Text style={[styles.buttonText, { color: t.onAccent }]}>불러오기</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 20, maxWidth: 480, width: '100%', alignSelf: 'center' },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  title: { fontSize: 20, fontWeight: '700' },
  body: { fontSize: 14, lineHeight: 21, marginBottom: 14 },
  input: { borderWidth: 1, borderRadius: 14, padding: 14, fontSize: 14, minHeight: 140, textAlignVertical: 'top' },
  button: { marginTop: 14, borderRadius: 16, paddingVertical: 16, alignItems: 'center' },
  buttonText: { fontSize: 16, fontWeight: '700' },
});
