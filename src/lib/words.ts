import raw from '@/data/words.json';

export type Band = 1 | 2 | 3;

export type Word = {
  id: number;
  band: Band;
  word: string;
  meaning: string;
  example: string;
  // 예문의 한글 뜻
  exampleKo: string;
  // 예문 속 낯선 단어의 뜻 (accuse의 예문 'He was accused of lying.' → [['lying', '거짓말하는 것']])
  glosses?: Gloss[];
  // 뜻이 여러 개이고 서로 정말 다를 때만 있다: 뜻마다 예문 하나씩 (certain: 확실한 / 어떤)
  senses?: Sense[];
};

// [예문에 나온 영어 그대로, 한글 뜻]
export type Gloss = [string, string];

export type Sense = { meaning: string; example: string; exampleKo: string; glosses?: Gloss[] };

export const WORDS = raw as Word[];

export const WORD_BY_ID = new Map(WORDS.map((w) => [w.id, w]));

export const BANDS: { band: Band; name: string }[] = [
  { band: 1, name: '기초' },
  { band: 2, name: '초급' },
  { band: 3, name: '초중급' },
];
