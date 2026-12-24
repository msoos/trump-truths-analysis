export interface Term {
  label: string;
  count: number;
  truths: number;
  monthly: number[];
  /** Indexes into posts.json: the first one, then the steps to each next one. */
  posts: number[];
  stop: boolean;
  examples: number[];
}

export interface Words {
  source: { truths: number; from: string; to: string; total_words: number; distinct_words: number };
  months: string[];
  month_words: number[];
  words: { word: string; display: string; count: number; truths: number; caps: number; stop: boolean; monthly: number[]; posts: number[]; examples: number[] }[];
  phrases: { phrase: string; display: string; count: number; truths: number; monthly: number[]; posts: number[]; examples: number[] }[];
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

/** `date` is a UTC midnight standing for the Washington date, `minute` the Washington time of day. */
export interface Post { id: string; created_at: string; likes: number | null; date: number; minute: number; month: string; at: number }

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

export async function loadPosts(): Promise<Post[]> {
  const index = await load<{ id: string[]; created_at: string[]; likes: (number | null)[] }>("index");
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
  const seen: Record<string, number> = {};
  return index.id.map((id, i) => {
    const created_at = index.created_at[i];
    const p = Object.fromEntries(parts.formatToParts(new Date(created_at)).map((x) => [x.type, Number(x.value)]));
    const month = `${p.year}-${String(p.month).padStart(2, "0")}`;
    const at = seen[month] ?? 0;
    seen[month] = at + 1;
    return { id, created_at, likes: index.likes[i], date: Date.UTC(p.year, p.month - 1, p.day), minute: 60 * p.hour + p.minute, month, at };
  });
}

const texts = new Map<string, Promise<string[]>>();
export const hasText = (post: Post) => texts.has(post.month);

export async function loadText(post: Post): Promise<string> {
  let month = texts.get(post.month);
  if (!month) {
    month = load<string[]>(`texts/${post.month}`);
    texts.set(post.month, month);
    month.catch(() => texts.delete(post.month));
  }
  return (await month)[post.at];
}
