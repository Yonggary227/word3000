import * as Speech from 'expo-speech';

// 단어·예문을 미국 영어로 조금 천천히 읽어준다 (휴대폰의 기본 영어 음성을 쓴다)
export function speak(text: string) {
  Speech.stop();
  Speech.speak(text, { language: 'en-US', rate: 0.9 });
}

export function stopSpeaking() {
  Speech.stop();
}
