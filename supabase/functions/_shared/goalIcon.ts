// Match complete words, including Hebrew. The first recognizable activity wins.
const groups = {
  gym: 'gym workout workouts crossfit weights lifting strength dumbbell fitness exercise training אימון אימונים כושר משקולות',
  book: 'read reading book books pages לקרוא קריאה ספר ספרים עמודים',
  mind: 'meditate meditation mindfulness breathing breathe מדיטציה נשימות',
  run: 'run running jog jogging walk walking steps hike hiking marathon לרוץ ריצה הליכה צעדים ללכת',
  bike: 'cycle cycling bike biking bicycle אופניים רכיבה',
  swim: 'swim swimming pool שחייה שחיה לשחות',
  sleep: 'sleep sleeping bedtime wake שינה לישון לקום',
  water: 'water hydrate hydration מים',
  food: 'cook cooking meal meals nutrition diet breakfast lunch dinner vegetables תזונה לבשל בישול ירקות',
  study: 'learn learning study studying course homework exam language lessons ללמוד לימודים שיעורים קורס מבחן',
  write: 'write writing journal journaling diary blog לכתוב כתיבה יומן',
  music: 'music piano guitar sing singing practice מוזיקה גיטרה פסנתר לנגן',
  money: 'save savings budget money להשקיע לחסוך כסף חיסכון',
  home: 'clean cleaning tidy laundry dishes לנקות ניקיון כביסה כלים',
  code: 'code coding programming javascript python תוכנה תכנות לתכנת קוד',
  project: 'project projects work business startup פרויקט עבודה לעבוד',
  yoga: 'yoga pilates stretching stretch יוגה פילאטיס מתיחות',
  phone: 'phone screen instagram tiktok טלפון מסך',
  dog: 'dog puppy כלב הכלב',
}
type Category = keyof typeof groups
const keywords = new Map<string, Category>()
for (const category of Object.keys(groups) as Category[]) {
  for (const word of groups[category].split(' ')) keywords.set(word, category)
}

export function goalIcon(title: string): Category | 'target' {
  const words: string[] = title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().match(/\p{L}+/gu) ?? []
  if (words.includes('כושר')) return 'gym'
  for (const word of words) {
    const icon = keywords.get(word)
    if (icon) return icon
  }
  return 'target'
}
