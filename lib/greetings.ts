import type { LanguageCode } from "./profile";

/*
 * Dashboard greetings, mostly in the three languages LEXI teaches, with a few
 * in English for variety. The
 * pick depends on the time of day and on a three-hour window, so a reload
 * shows the same line and it only changes every few hours.
 */

export type DayPeriod = "lateNight" | "morning" | "midday" | "afternoon" | "evening";

export type GreetingLanguage = LanguageCode | "en";

export type Greeting = {
  language: GreetingLanguage;
  /** `{name}` is replaced with the profile name. */
  text: string;
  /** English meaning, shown under the greeting. English lines have none. */
  gloss?: string;
  /** Empty means it fits any time of day. */
  periods: readonly DayPeriod[];
};

export const GREETINGS: readonly Greeting[] = [
  // Late night
  { language: "zh", text: "夜猫子，{name}？", gloss: "Night owl, {name}?", periods: ["lateNight"] },
  { language: "zh", text: "还没睡吗，{name}？", gloss: "Still up, {name}?", periods: ["lateNight"] },
  { language: "ja", text: "夜更かしですか、{name}？", gloss: "Staying up late, {name}?", periods: ["lateNight"] },
  { language: "ko", text: "아직 안 자요, {name}?", gloss: "Not asleep yet, {name}?", periods: ["lateNight"] },
  { language: "ko", text: "늦게까지 공부하네요, {name}", gloss: "Studying late, {name}", periods: ["lateNight", "evening"] },

  // Morning
  { language: "zh", text: "早上好，{name}", gloss: "Good morning, {name}", periods: ["morning"] },
  { language: "ja", text: "おはよう、{name}", gloss: "Morning, {name}", periods: ["morning"] },
  { language: "ko", text: "좋은 아침이에요, {name}", gloss: "Good morning, {name}", periods: ["morning"] },
  { language: "zh", text: "一日之计在于晨，{name}", gloss: "The day is planned in the morning, {name}", periods: ["morning"] },
  { language: "ja", text: "今日もがんばろう、{name}", gloss: "Let's do our best today too, {name}", periods: ["morning"] },
  { language: "ko", text: "오늘도 화이팅, {name}!", gloss: "You've got this today, {name}!", periods: ["morning", "afternoon"] },

  // Midday
  { language: "zh", text: "吃饭了吗，{name}？", gloss: "Have you eaten, {name}?", periods: ["midday"] },
  { language: "ko", text: "점심 먹었어요, {name}?", gloss: "Had lunch yet, {name}?", periods: ["midday"] },
  { language: "ja", text: "こんにちは、{name}", gloss: "Hello, {name}", periods: ["midday", "afternoon"] },

  // Afternoon
  { language: "zh", text: "下午好，{name}", gloss: "Good afternoon, {name}", periods: ["afternoon"] },
  { language: "ja", text: "ちょっと休憩しよう、{name}", gloss: "Let's take a short break, {name}", periods: ["afternoon"] },
  { language: "ko", text: "안녕하세요, {name}", gloss: "Hello, {name}", periods: ["midday", "afternoon"] },
  { language: "zh", text: "加油，{name}！", gloss: "Keep going, {name}!", periods: ["afternoon", "evening"] },

  // Evening
  { language: "zh", text: "晚上好，{name}", gloss: "Good evening, {name}", periods: ["evening"] },
  { language: "ja", text: "こんばんは、{name}", gloss: "Good evening, {name}", periods: ["evening"] },
  { language: "ko", text: "좋은 저녁이에요, {name}", gloss: "Good evening, {name}", periods: ["evening"] },
  { language: "ja", text: "お疲れさまです、{name}", gloss: "Thanks for your hard work today, {name}", periods: ["evening", "lateNight"] },
  { language: "ko", text: "오늘 하루 어땠어요, {name}?", gloss: "How was your day, {name}?", periods: ["evening"] },

  // English
  { language: "en", text: "Night owl, {name}?", periods: ["lateNight"] },
  { language: "en", text: "Burning the midnight oil, {name}?", periods: ["lateNight"] },
  { language: "en", text: "Morning, {name}. Coffee first?", periods: ["morning"] },
  { language: "en", text: "A quick lunch-break round, {name}?", periods: ["midday"] },
  { language: "en", text: "Evening, {name}. One more round?", periods: ["evening"] },
  { language: "en", text: "Good to see you, {name}", periods: [] },
  { language: "en", text: "Back for more, {name}?", periods: [] },

  // Any time: sayings about learning
  { language: "zh", text: "学而时习之，{name}", gloss: "Learn, and review it often, {name} (Analects)", periods: [] },
  { language: "zh", text: "熟能生巧，{name}", gloss: "Practice makes perfect, {name}", periods: [] },
  { language: "ja", text: "継続は力なり、{name}", gloss: "Persistence is power, {name}", periods: [] },
  { language: "ko", text: "천 리 길도 한 걸음부터, {name}", gloss: "A thousand-li road starts with one step, {name}", periods: [] },
  { language: "ja", text: "千里の道も一歩から、{name}", gloss: "A journey of a thousand miles begins with one step, {name}", periods: [] },
];

export const GREETING_WINDOW_HOURS = 3;
const WINDOW_MS = GREETING_WINDOW_HOURS * 60 * 60 * 1000;

export function dayPeriod(date: Date): DayPeriod {
  const hour = date.getHours();
  if (hour < 5) return "lateNight";
  if (hour < 11) return "morning";
  if (hour < 14) return "midday";
  if (hour < 18) return "afternoon";
  if (hour < 22) return "evening";
  return "lateNight";
}

function poolFor(period: DayPeriod): Greeting[] {
  return GREETINGS.filter((greeting) => greeting.periods.length === 0 || greeting.periods.includes(period));
}

// A small integer hash, so neighbouring windows land far apart in the pool.
function scramble(value: number): number {
  let x = value | 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
}

function rawPick(date: Date): Greeting {
  const pool = poolFor(dayPeriod(date));
  const window = Math.floor(date.getTime() / WINDOW_MS);
  return pool[scramble(window) % pool.length]!;
}

/**
 * The greeting for this moment. It is fixed for the current three-hour window,
 * and steps past the line the previous window would have shown, so the same
 * greeting does not come up twice in a row.
 */
export function pickGreeting(date: Date): Greeting {
  const pool = poolFor(dayPeriod(date));
  const candidate = rawPick(date);
  if (candidate !== rawPick(new Date(date.getTime() - WINDOW_MS))) return candidate;
  return pool[(pool.indexOf(candidate) + 1) % pool.length]!;
}

/** Puts the name in. Without a name, the name and the comma before it are dropped. */
export function fillName(template: string, name: string): string {
  if (name === "") return template.replace(/\s*[,，、]\s*\{name\}/g, "").replaceAll("{name}", "");
  return template.replaceAll("{name}", name);
}
