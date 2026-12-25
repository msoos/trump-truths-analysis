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

export interface Stats {
  truths: number;
  /** [weekday, Monday first][hour] */
  weekday_hour: number[][];
}

/** `ratio` compares the likes with the month's median post. `date` is a UTC midnight standing for the Washington date, `minute` the Washington time of day. */
export interface Post { id: string; created_at: string; likes: number | null; replies: number | null; ratio: number | null; date: number; minute: number; month: string; at: number }

export interface Insights {
  source: { updated: string; steps: { label: string; truths: number }[]; headlines_cut: number; signatures_cut: number };
  capitals: { share: number };
}

/** Names for some posts in the chart of replies, from a hand-edited file. */
export interface ReplyLabel { id: string; label: string }

/** Signed on `date` in Washington. `about` lists, for each lowercase word or phrase, indexes into `orders`. */
export interface Orders {
  orders: { title: string; date: string; proclamation: boolean; url: string }[];
  about: Record<string, number[]>;
}

/** Tariffs he announced, from a hand-edited file. `due` is the day he named, `end` the day the tariff began. */
export interface Threat { posts: string[]; label: string; result: string; outcome: "came" | "partly" | "no" | "open"; note: string; due?: string; end?: string; orders?: { url: string; quote?: string }[]; source?: string }

/** Ids of the posts that name each person, sorted by tone in a hand-edited file. */
export interface Person { name: string; label: string; quote: string; kind: string[]; neutral: string[]; harsh: string[] }

export async function load<T>(name: string): Promise<T> {
  const res = await fetch(`./data/${name}.json`);
  if (!res.ok) throw new Error(`${name}.json: HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

export async function loadPosts(): Promise<Post[]> {
  const index = await load<{ id: string[]; created_at: string[]; likes: (number | null)[]; replies: (number | null)[]; ratio: (number | null)[] }>("index");
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
  const seen: Record<string, number> = {};
  return index.id.map((id, i) => {
    const created_at = index.created_at[i];
    const p = Object.fromEntries(parts.formatToParts(new Date(created_at)).map((x) => [x.type, Number(x.value)]));
    const month = `${p.year}-${String(p.month).padStart(2, "0")}`;
    const at = seen[month] ?? 0;
    seen[month] = at + 1;
    return { id, created_at, likes: index.likes[i], replies: index.replies[i], ratio: index.ratio[i], date: Date.UTC(p.year, p.month - 1, p.day), minute: 60 * p.hour + p.minute, month, at };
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
