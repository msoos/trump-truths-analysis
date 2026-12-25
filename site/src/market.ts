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
    const side = width < 700 ? 0 : 72, columns = Math.floor((width - side) / CELL), cell = (width - side) / columns;
    const rows: { top: number; up: number; height: number }[] = [];
    let height = 0;
    for (let i = 0; i < topic.moves.length; i += columns) {
      const values = topic.moves.slice(i, i + columns).flatMap((m) => m.path);
      const up = Math.max(ROW / 2, Math.max(...values) * percent + 4), down = Math.max(ROW / 2, 4 - Math.min(...values) * percent);
      rows.push({ top: height, up, height: up + down });
      height += up + down;
    }
    const chart = svg("svg", { width, height });
    const name = (month: string) => new Date(`${month}-15`).toLocaleDateString("en-US", { month: "short" });
    if (side) rows.forEach(({ top, up }, i) => {
      const inRow = topic.moves.slice(i * columns, (i + 1) * columns).map((m) => byId.get(m.posts[0])!.month);
      const from = inRow[0], to = inRow[inRow.length - 1], [y1, y2] = [from.slice(0, 4), to.slice(0, 4)];
      chart.append(svg("text", { class: "name", x: 0, y: top + up }, from === to ? name(from) : `${name(from)}–${name(to)}`),
        svg("text", { class: "faint", x: 0, y: top + up + 15 }, y1 === y2 ? y1 : `${y1}–${y2.slice(2)}`));
    });
    let month = "";
    topic.moves.forEach((m, i) => {
      const row = rows[Math.floor(i / columns)], left = side + (i % columns) * cell + 3, mid = row.top + row.up;
      const x = (n: number) => left + (n / (before + after)) * (cell - 8);
      const path = (from: number, to: number) => `M${m.path.slice(from, to + 1).map((v, n) => `${x(from + n).toFixed(1)} ${(mid - v * percent).toFixed(1)}`).join("L")}`;
      const post = byId.get(m.posts[0])!;
      const g = svg("g", { class: "move", "data-tip": i });
      g.append(svg("rect", { x: left - 3, y: row.top, width: cell, height: row.height }), svg("line", { class: "rule", x1: left, x2: x(before + after), y1: mid, y2: mid }),
        svg("path", { class: "before", d: path(0, before) }), svg("path", { class: "after", d: path(before, before + after) }),
        svg("circle", { cx: x(before), cy: mid, r: 1.8 }));
      if (named.has(m)) g.append(svg("text", { class: "value", x: x(before + after), y: mid + (end(m) > 0 ? 13 : -6), "text-anchor": "end" }, signed(end(m))));
      if (post.month !== month) {
        month = post.month;
        g.append(svg("text", { class: "faint", x: left, y: mid - 13 }, !side && (month.endsWith("-01") || !i) ? `${name(month)} ${month.slice(2, 4)}` : name(month)));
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
