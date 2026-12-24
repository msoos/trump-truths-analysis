export interface Term {
  label: string;
  count: number;
  truths: number;
  monthly: number[];
  hourly: number[];
  stop: boolean;
  examples: number[];
}

export interface Words {
  source: { truths: number; from: string; to: string; total_words: number; distinct_words: number };
  months: string[];
  month_words: number[];
  hour_words: number[];
  words: { word: string; display: string; count: number; truths: number; caps: number; stop: boolean; monthly: number[]; hourly: number[]; examples: number[] }[];
  phrases: { phrase: string; display: string; count: number; truths: number; monthly: number[]; hourly: number[]; examples: number[] }[];
}

export interface Timing {
  truths: number;
  /** [weekday, Monday first][hour] */
  weekday_hour: number[][];
  monthly: { month: string; count: number; partial: boolean }[];
}

export interface Stats {
  timing: { own: Timing; all: Timing };
  length: { median: number; max: number; truths: number; bins: { from: number; to: number | null; count: number }[] };
}

export interface Post { id: string; created_at: string; likes: number | null; text: string }

export interface Ratio { word: string; ratio: number; truths: number }
export interface Engagement { most: Ratio[]; least: Ratio[]; words: number; length: { ratio: number; truths: number }[] }

export interface Insights {
  source: { updated: string; steps: { label: string; truths: number }[]; headlines_cut: number; signatures_cut: number };
  months: { month: string; words: string[] }[];
  capitals: { share: number };
  engagement: { likes: Engagement; reposts: Engagement };
}

export async function load<T>(name: string): Promise<T> {
  const res = await fetch(`./data/${name}.json`);
  if (!res.ok) throw new Error(`${name}.json: HTTP ${res.status}`);
  return res.json() as Promise<T>;
}
