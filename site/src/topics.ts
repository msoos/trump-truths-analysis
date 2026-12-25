import { el, fmt } from "./charts";
import type { Post, Words } from "./data";
import { DAY, monthTicks } from "./dots";
import { link, onWidth, postTip, svg, tips } from "./tips";

/** Words that mean the same topic, from a hand-edited file. With `every`, scattered mentions are drawn too. */
export interface Topic { label: string; kind: string; terms: string[]; every?: boolean }
interface Burst { topic: Topic; from: number; to: number; weeks: number[]; most: number }

const KINDS = { abroad: "Abroad", money: "Economy", foes: "Opponents", votes: "Elections", courts: "Courts and Congress", crime: "Crime and cities", building: "His building projects" };
const nameWidth = (t: Topic) => t.label.length * 7 + 8;
const GAP = 1, FEWEST = 7, PEAK = 4, TEXT = 13;

/** Weeks with posts, split where the topic rests for more than GAP weeks, without single posts at the ends. */
function bursts(topic: Topic, weeks: number[]): Burst[] {
  if (topic.every) {
    const from = weeks.findIndex((n) => n > 0), to = weeks.findLastIndex((n) => n > 0) + 1;
    return [{ topic, from, to, weeks: weeks.slice(from, to), most: Math.max(...weeks) }];
  }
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
    const narrow = width < 700, left = narrow ? 0 : 112;
    const slot = (width - left) / count, scale = narrow ? 1.6 : 2.2;
    type Placed = Burst & { a: number; z: number; text: number; end: boolean; above: boolean; unnamed?: boolean };
    const under = (b: Placed, row: Placed[]) => Math.max(...row.flatMap((o) => o.weeks.filter((_, i) => { const at = o.from + i - b.from; return at >= 0 && at * slot < nameWidth(b.topic); }))) * scale;
    const free = (taken: { a: number; z: number; topic?: Topic }[], a: number, z: number) => a >= left && z <= width && !taken.some((t) => { const gap = t.topic ? 30 : 8; return a < t.z + gap && z + gap > t.a; });
    const after = (s: { end: boolean; above: boolean }) => !s.end && !s.above;
    /** A topic named before its bars and the next one named after them would look like one topic. */
    const clear = (row: Placed[], s: { a: number; end: boolean; above: boolean }) => {
      const before = row.filter((o) => o.a < s.a).sort((p, q) => q.a - p.a)[0], next = row.filter((o) => o.a > s.a).sort((p, q) => p.a - q.a)[0];
      return after(s) ? !before || after(before) : !next || !after(next);
    };
    /** Places all bursts of a topic in a row, or none. */
    const place = (row: Placed[], list: Burst[]) => {
      const added: Placed[] = [];
      for (const b of list) {
        const x0 = left + b.from * slot, x1 = left + b.to * slot, size = nameWidth(b.topic);
        const above = { a: x0, z: Math.max(x1, x0 + size), text: x0, end: false, above: true };
        const beside = [{ a: x0, z: x1 + size, text: x1 + 4, end: false, above: false }, { a: x0 - size, z: x1, text: x0 - 4, end: true, above: false }];
        const others = [...row, ...added.map((o) => ({ ...o, topic: undefined })), ...list.filter((o) => o !== b).map((o) => ({ a: left + o.from * slot, z: left + o.to * slot, topic: undefined }))];
        const spot = [...(x1 - x0 > width / 3 ? [above] : beside), above].find((s) => free(others, s.a, s.z) && clear(row, s));
        if (!spot) return false;
        added.push({ ...b, ...spot });
      }
      row.push(...added);
      return true;
    };

    const chart = svg("svg", { width });
    const ticks = monthTicks(start, days, narrow ? 6 : 3).map(({ at, label }) => ({ px: left + Math.max(0, at * days / 7 * slot), label }));
    const lines = ticks.map(({ px }) => svg("line", { class: "rule", x1: px, x2: px, y1: 18, y2: 0 }));
    chart.append(...lines);
    const axis = (y: number) => { for (const { px, label } of ticks) if (px + 60 < width) chart.append(svg("text", { class: "faint", x: px, y }, label)); };
    axis(10);
    let y = 18;
    for (const [kind, name] of Object.entries(KINDS)) {
      const rows: Placed[][] = [];
      /** Rows of a topic with too many bursts to name each: it is named once, so nothing else may be there. */
      const alone = new Set<Placed[]>();
      const lists = topics.map((t) => items.filter((b) => b.topic === t)).filter((l) => l.length && l[0].topic.kind === kind);
      for (const list of lists.sort((a, b) => Math.max(...b.map((i) => i.most)) - Math.max(...a.map((i) => i.most)))) {
        if (!list[0].topic.every && rows.some((row) => !alone.has(row) && place(row, list))) continue;
        const row: Placed[] = [];
        if (list[0].topic.every || !place(row, list)) alone.add(row), row.push(...list.map((b, i) => {
          const a = left + b.from * slot, beside = i === 0 && a - nameWidth(b.topic) >= left;
          return { ...b, a, z: left + b.to * slot, text: beside ? a - 4 : a, end: beside, above: i === 0 && !beside, unnamed: i > 0 };
        }));
        rows.push(row);
      }
      chart.append(svg("line", { class: "rule", x1: 0, x2: width, y1: y + 4, y2: y + 4 }), ...(narrow ? [name] : name.split(/ (?=and |projects)/)).map((part, i) => svg("text", { class: "kind", x: 0, y: y + 20 + i * 17 }, part)));
      y += narrow ? 24 : 6;
      for (const row of rows) {
        row.sort((a, b) => a.from - b.from).forEach((b, i) => { if (i && row[i - 1].topic === b.topic) Object.assign(b, { unnamed: true, above: false }); });
        y += Math.max(TEXT, ...row.map((b) => Math.max(b.most * scale, b.above ? under(b, row) + 14 : 0))) + 4;
        for (const b of row) {
          const t = topics.indexOf(b.topic);
          b.weeks.forEach((n, i) => {
            if (n) chart.append(svg("rect", { class: `topic ${kind}`, x: left + (b.from + i) * slot + 0.5, width: Math.max(slot - 1, 1), y: y - n * scale, height: n * scale, "data-tip": `${t} ${b.from + i}` }));
          });
          if (!b.unnamed) chart.append(svg("text", { class: "topic-name", x: b.text, y: b.above ? y - under(b, row) - 3 : y - 1, "text-anchor": b.end ? "end" : "start" }, b.topic.label));
        }
      }
      y += 6;
    }
    for (const l of lines) l.setAttribute("y2", String(y));
    axis(y + 14);
    chart.setAttribute("height", String(y + 18));
    el("topics-chart").querySelector("svg")?.remove();
    el("topics-chart").prepend(chart);
  });
}
