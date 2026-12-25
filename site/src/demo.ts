import { el, fmt, lines, make } from "./charts";
import { day, name, weekOf } from "./context";
import { load } from "./data";

interface Lag { posts: number; share: number[]; usual: number[] }
interface Topic { word: string; posts: number[]; fox: (number | null)[]; fox_lag: Lag }
interface Demo {
  months: string[];
  grudges: Record<string, number[]>;
  weeks: string[];
  topics: Topic[];
  all: Lag;
}

function showGrudges({ grudges, months }: Demo) {
  const labels = months.map((m) => day(`${m}-01`, { month: "short", year: "numeric" }));
  const series = Object.entries(grudges).map(([name, values], color) => ({ name, values, color }));
  lines("grudges", labels, series, (i) => series.map((s) => [`${s.name}: ${fmt(s.values[i], 1)}`, `per 10,000 words, ${labels[i]}`]));
}

function showLag(t: Lag, label: string) {
  const hours = (n: number, unit: string) => (n === 0 ? "his post" : `${n < 0 ? "−" : "+"}${Math.abs(n)} ${unit}`);
  const range = (n: number, unit: string) => Array.from({ length: 2 * n + 1 }, (_, i) => hours(i - n, unit));

  el("fox-sub").textContent = `Share of Fox News shows that say ${label}, by hours before and after his ${fmt(t.posts)} posts that came after a day without one. “Usual” is the same hour a week earlier and later.`;
  const h = range(24, "h");
  lines("fox-lag", h, [{ name: "Fox", color: 0, values: t.share }, { name: "Usual", color: 1, values: t.usual }],
    (i) => [[`${fmt(t.share[i], 0)}% of shows`, `${h[i]}, usually ${fmt(t.usual[i], 0)}%`]]);
}

function showWeeks(t: Topic, weeks: string[]) {
  const labels = weeks.map((w) => day(w, { month: "short", year: "numeric" }));
  const weekly = (id: string, values: (number | null)[], text: (n: number) => string) => lines(id, labels, [{ name: name(t.word), color: 0, values: values as number[] }],
    (i) => [[values[i] === null ? "No data" : text(values[i]!), weekOf(weeks[i])]]);
  weekly("week-posts", t.posts, (n) => `${fmt(n)} ${n === 1 ? "post" : "posts"}`);
  weekly("week-fox", t.fox, (n) => `${fmt(n, 0)}% of shows`);
}

try {
  const demo = await load<Demo>("demo");
  const select = el("topic") as HTMLSelectElement;
  select.append(make("option", { value: "" }, `All ${demo.topics.length} words`), ...demo.topics.map((t) => make("option", { value: t.word }, name(t.word))));
  const show = () => {
    const topic = demo.topics.find((t) => t.word === select.value);
    showLag(topic?.fox_lag ?? demo.all, topic ? `“${name(topic.word)}”` : "the word");
    el("weekly").hidden = !topic;
    if (topic) showWeeks(topic, demo.weeks);
  };
  select.addEventListener("change", show);
  show();
  showGrudges(demo);
} catch (e) {
  console.error(e);
  el("error").textContent = "The data could not be loaded.";
  el("error").hidden = false;
}
