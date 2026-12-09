import { StyleSheet, View } from 'react-native';

// 톱니바퀴 아이콘. 글자(⚙)는 기기 글꼴마다 모양이 달라서 도형으로 직접 그린다:
// 막대 4개(톱니 8개) + 둥근 몸통 + 가운데 구멍. public/index.html의 #boot .gear와 같은 모양이다.
export function GearIcon({ color, hole }: { color: string; hole: string }) {
  return (
    <View style={styles.box}>
      {['0deg', '45deg', '90deg', '135deg'].map((rotate) => (
        <View key={rotate} style={[styles.tooth, { backgroundColor: color, transform: [{ rotate }] }]} />
      ))}
      <View style={[styles.body, { backgroundColor: color }]} />
      <View style={[styles.hole, { backgroundColor: hole }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: 22, height: 22 },
  tooth: { position: 'absolute', left: 8.5, top: 0, width: 5, height: 22, borderRadius: 1.5 },
  body: { position: 'absolute', left: 3, top: 3, width: 16, height: 16, borderRadius: 8 },
  hole: { position: 'absolute', left: 7.5, top: 7.5, width: 7, height: 7, borderRadius: 3.5 },
});
