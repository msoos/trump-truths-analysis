import { el, fmt } from "./charts";
import type { Post } from "./data";
import { link, onWidth, postTip, svg, tips } from "./tips";

interface Topic { moves: { posts: string[]; path: number[] }[]; about: number; shown: number; typical: number; usual: number }
/** `path` is in percent, by hour, from `before` hours before the hour of the post. */
export interface Market { before: number; after: number; tariffs: Topic; iran: Topic }

const signed = (n: number) => `${n < 0 ? "−" : "+"}${fmt(Math.abs(n), 1)}%`;
const CELL = 44, ROW = 36, NAMED = 10;

function grid(id: string, topic: Topic, { before, after }: Market, percent: number, all: Post[], term: string) {
  const byId = new Map(all.map((p) => [p.id, p]));
  const end = (m: { path: number[] }) => m.path[m.path.length - 1];
  const named = new Set([...topic.moves].sort((a, b) => Math.abs(end(b)) - Math.abs(end(a))).slice(0, NAMED));
  tips(id, (i) => {
    const m = topic.moves[Number(i)], post = byId.get(m.posts[0])!;
    const more = m.posts.length > 1 ? ` ${m.posts.length} posts that hour; this is the first.` : "";
    return { nodes: postTip(post, { note: `${signed(end(m))} after ${after} hours.${more}`, term }), url: link(post) };
  });
  onWidth(id, (width) => {
    const columns = Math.floor(width / CELL), cell = width / columns;
    const middle = (i: number) => Math.floor(i / columns) * ROW + 24;
    const above = Math.max(0, ...topic.moves.map((m, i) => Math.max(...m.path) * percent - middle(i) + 4));
    const below = Math.max(...topic.moves.map((m, i) => middle(i) - Math.min(...m.path) * percent + 6));
    const height = Math.max(below, middle(topic.moves.length - 1) + 20);
    const chart = svg("svg", { width, height: height + above, viewBox: `0 ${-above} ${width} ${height + above}` });
    let month = "";
    topic.moves.forEach((m, i) => {
      const left = (i % columns) * cell + 3, mid = middle(i);
      const x = (n: number) => left + (n / (before + after)) * (cell - 8);
      const path = (from: number, to: number) => `M${m.path.slice(from, to + 1).map((v, n) => `${x(from + n).toFixed(1)} ${(mid - v * percent).toFixed(1)}`).join("L")}`;
      const post = byId.get(m.posts[0])!;
      const g = svg("g", { class: "move", "data-tip": i });
      g.append(svg("rect", { x: left - 3, y: mid - ROW / 2, width: cell, height: ROW }), svg("line", { class: "rule", x1: left, x2: x(before + after), y1: mid, y2: mid }),
        svg("path", { class: "before", d: path(0, before) }), svg("path", { class: "after", d: path(before, before + after) }),
        svg("circle", { cx: x(before), cy: mid, r: 1.8 }));
      if (named.has(m)) g.append(svg("text", { class: "value", x: x(before + after), y: mid + (end(m) > 0 ? 13 : -6), "text-anchor": "end" }, signed(end(m))));
      if (post.month !== month) {
        month = post.month;
        g.append(svg("text", { class: "faint", x: left, y: mid - 13 }, new Date(`${month}-15`).toLocaleDateString("en-US", month.endsWith("-01") || !i ? { month: "short", year: "2-digit" } : { month: "short" })));
      }
      chart.append(g);
    });
    el(id).querySelector("svg")?.remove();
    el(id).prepend(chart);
  });
}

export function showMarket(market: Market, all: Post[]) {
  for (const [name, topic] of [["tariffs", market.tariffs], ["iran", market.iran]] as const) {
    el(`market-${name}-count`).textContent = `${fmt(topic.shown)} of ${fmt(topic.about)} posts; the rest came when trading was closed or about to close. Six hours later the price was typically ${fmt(topic.typical, 2)}% away, up or down. After hours without such a post, from the days around them, it was ${fmt(topic.usual, 2)}%.`;
  }
  grid("market-tariffs", market.tariffs, market, 12, all, "tariff");
  grid("market-iran", market.iran, market, 4, all, "iran");
}
