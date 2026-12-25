import { el, fmt } from "./charts";
import type { Post, Words } from "./data";
import { DAY, monthTicks } from "./dots";
import { link, onWidth, postTip, svg, tips } from "./tips";

/** Words that mean the same topic, from a hand-edited file. */
export interface Topic { label: string; kind: string; terms: string[] }
interface Burst { topic: Topic; from: number; to: number; weeks: number[]; most: number }

const nameWidth = (t: Topic) => t.label.length * 7 + 8;
const GAP = 1, FEWEST = 7, PEAK = 4, TEXT = 13;

/** Weeks with posts, split where the topic rests for more than GAP weeks, without single posts at the ends. */
function bursts(topic: Topic, weeks: number[]): Burst[] {
  const found: Burst[] = [];
  let from = -1, last = -1;
  const close = () => {
    while (from < last && weeks[from] < 2) from++;
    while (last > from && weeks[last] < 2) last--;
    const part = weeks.slice(from, last + 1);
    if (from >= 0 && part.reduce((a, b) => a + b) >= FEWEST && Math.max(...part) >= PEAK) found.push({ topic, from, to: last + 1, weeks: part, most: Math.max(...part) });
  };
  weeks.forEach((n, i) => {
    if (!n) return;
    if (from < 0 || i - last > GAP + 1) { close(); from = i; }
    last = i;
  });
  close();
  return found;
}

export function showTopics(topics: Topic[], words: Words, all: Post[]) {
  const byTerm = new Map<string, { posts: number[] }>([...words.phrases.map((p) => [p.phrase, p] as const), ...words.words.map((w) => [w.word, w] as const)]);
  const start = Date.parse(`${words.months[0]}-01T00:00:00Z`);
  const days = Math.max(...all.map((p) => p.date - start)) / DAY + 1, count = Math.ceil(days / 7);
  const posts = topics.map((t) => {
    const found = new Set<number>();
    for (const name of t.terms) { let at = 0; for (const step of byTerm.get(name)?.posts ?? []) found.add(at += step); }
    const weeks = Array.from({ length: count }, (): Post[] => []);
    for (const i of found) weeks[Math.floor((all[i].date - start) / DAY / 7)].push(all[i]);
    return weeks;
  });
  const items = topics.flatMap((t, i) => bursts(t, posts[i].map((w) => w.length)));

  tips("topics-chart", (tip) => {
    const [t, week] = tip.split(" ").map(Number), those = posts[t][week];
    const top = those.reduce((a, b) => ((b.likes ?? 0) > (a.likes ?? 0) ? b : a));
    const from = new Date(start + week * 7 * DAY).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric" });
    return { nodes: postTip(top, { note: `${topics[t].label}: ${fmt(those.length)} ${those.length === 1 ? "post" : "posts"} in the week from ${from}.${those.length === 1 ? "" : " The most liked:"}`, term: topics[t].terms[0] }), url: link(top) };
  });

  onWidth("topics-chart", (width) => {
    const slot = width / count, scale = width < 700 ? 1.6 : 2.2;
    const underName = (b: Burst) => Math.max(...b.weeks.slice(0, Math.ceil(nameWidth(b.topic) / slot))) * scale;
    const rows: { taken: [number, number][]; items: (Burst & { text: number; end: boolean; above: boolean })[] }[] = [];
    for (const b of [...items].sort((a, b) => b.most - a.most || a.from - b.from)) {
      const size = nameWidth(b.topic), x0 = b.from * slot, x1 = b.to * slot;
      const spots = [{ from: x0, to: x1 + size, text: x1 + 4, end: false, above: false }, { from: x0 - size, to: x1, text: x0 - 4, end: true, above: false }].filter((s) => s.from >= 0 && s.to <= width);
      if (!spots.length || x1 - x0 > width / 3) spots.splice(0, 2, { from: x0, to: Math.max(x1, x0 + size), text: x0, end: false, above: true });
      const fits = () => { for (const row of rows) for (const s of spots) if (row.items[0].above === s.above && !row.taken.some(([a, z]) => s.from < z + 8 && s.to + 8 > a)) return { row, s }; };
      const spot = fits() ?? { row: (rows.push({ taken: [], items: [] }), rows[rows.length - 1]), s: spots[0] };
      spot.row.taken.push([spot.s.from, spot.s.to]);
      spot.row.items.push({ ...b, ...spot.s, from: b.from, to: b.to });
    }
    const chart = svg("svg", { width });
    let y = 14;
    const ticks = monthTicks(start, days, width < 700 ? 6 : 3).map(({ at, label }) => ({ px: Math.max(0, at * days / 7 * slot), label }));
    const lines = ticks.map(({ px }) => svg("line", { class: "rule", x1: px, x2: px, y1: 18, y2: 0 }));
    chart.append(...lines);
    const axis = (y: number) => { for (const { px, label } of ticks) if (px + 60 < width) chart.append(svg("text", { class: "faint", x: px, y }, label)); };
    axis(10);
    for (const row of rows) {
      const above = row.items[0].above;
      y += Math.max(TEXT, ...row.items.map((b) => Math.max(b.most * scale, above ? underName(b) + 14 : 0))) + 4;
      for (const b of row.items) {
        const t = topics.indexOf(b.topic);
        b.weeks.forEach((n, i) => {
          if (n) chart.append(svg("rect", { class: `topic ${b.topic.kind}`, x: (b.from + i) * slot + 0.5, width: Math.max(slot - 1, 1), y: y - n * scale, height: n * scale, "data-tip": `${t} ${b.from + i}` }));
        });
        chart.append(svg("text", { class: "topic-name", x: b.text, y: above ? y - underName(b) - 3 : y - 1, "text-anchor": b.end ? "end" : "start" }, b.topic.label));
      }
    }
    for (const l of lines) l.setAttribute("y2", String(y));
    axis(y + 16);
    chart.setAttribute("height", String(y + 20));
    el("topics-chart").querySelector("svg")?.remove();
    el("topics-chart").prepend(chart);
  });
}
