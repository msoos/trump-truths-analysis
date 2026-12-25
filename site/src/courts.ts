import { el, fmt, make } from "./charts";
import type { Post } from "./data";
import { DAY, monthTicks } from "./dots";
import { link, onWidth, outside, postTip, svg, tips } from "./tips";

type Side = "for" | "against" | "partly";
export interface Courts { first: string; updated: string; cases: { name: string; court: string; url: string; rulings: [day: number, side: Side, kind: string][] }[] }
/** What he said about a ruling, from a hand-edited file. */
export interface CourtQuote { id: string; side: "for" | "against"; label: string; about: string }

const BLOCK = 5, LANE = 18, LEFT = 8;

export function showCourts({ first, updated, cases }: Courts, quotes: CourtQuote[], all: Post[]) {
  const start = Date.parse(first);
  const days = Math.max(...all.map((p) => p.date - start)) / DAY + 1, weeks = Math.ceil(days / 7);
  const date = (day: number) => new Date(start + day * DAY).toLocaleDateString("en-US", { timeZone: "UTC", dateStyle: "long" });
  const rulings = cases.flatMap((c) => c.rulings.map(([day, side, kind]) => ({ c, day, side, kind, supreme: kind === "Supreme Court" })));
  const of = (side: Side) => rulings.filter((r) => r.side === side);
  el("rulings-for").textContent = fmt(of("for").length);
  el("rulings-against").textContent = fmt(of("against").length);
  el("rulings-partly").textContent = fmt(of("partly").length);
  el("courts-updated").textContent = date((Date.parse(updated) - start) / DAY);
  const byId = new Map(all.map((p) => [p.id, p]));
  const said = quotes.map((q, i) => ({ ...q, i, post: byId.get(q.id)! })).sort((a, b) => a.post.date - b.post.date);

  tips("court-rulings", (tip) => {
    const i = Number(tip.slice(1));
    if (tip[0] === "q") return { nodes: postTip(quoteAt(i).post, { term: quoteAt(i).label.slice(1, -1) }), url: link(quoteAt(i).post) };
    const { c, day, side, kind } = rulings[i];
    return { url: c.url, nodes: [make("strong", {}, `${side === "for" ? "Won" : "Lost"}: ${c.name}`), make("p", {}, `${kind}, ${date(day)}. ${c.court}`),
      ...(c.url ? [make("span", { className: "sub" }, outside(c.url, "Open the docket"))] : [])] };
  });
  const quoteAt = (i: number) => said.find((q) => q.i === i)!;

  onWidth("court-rulings", (width) => {
    const slot = (width - 2 * LEFT) / weeks;
    const x = (day: number) => LEFT + (day / 7) * slot;
    const stacks = { for: Array<number>(weeks).fill(0), against: Array<number>(weeks).fill(0) };
    const blocks = rulings.map((r, i) => ({ ...r, i })).filter((r) => r.side !== "partly").sort((a, b) => Number(b.supreme) - Number(a.supreme) || a.day - b.day)
      .map((r) => { const week = Math.floor(r.day / 7); return { ...r, week, at: stacks[r.side as "for" | "against"][week]++ }; });
    const tall = { for: Math.max(...stacks.for) * BLOCK, against: Math.max(...stacks.against) * BLOCK };

    const placed = said.flatMap((q) => {
      const cx = x((q.post.date - start) / DAY + 0.5), size = (q.label.length + q.about.length + 2) * 6.4;
      return [{ ...q, cx, size, end: cx + 6 + size > width }];
    });
    const lanes: Record<"for" | "against", { from: number; to: number; lane: number }[]> = { for: [], against: [] };
    const written = placed.map((q) => {
      const from = q.end ? q.cx - 6 - q.size : q.cx + 6, to = from + q.size;
      if (from < 0) return { ...q, lane: -1 };
      let lane = 0;
      while (lanes[q.side].some((l) => l.lane === lane && from - 12 < l.to && to + 12 > l.from)) lane++;
      lanes[q.side].push({ from: Math.min(from, q.cx), to: Math.max(to, q.cx), lane });
      return { ...q, lane };
    });
    const room = (side: "for" | "against") => (Math.max(-1, ...written.filter((q) => q.side === side).map((q) => q.lane)) + 1) * LANE;
    const axis = room("for") + 10 + tall.for + 4, floor = axis + 18 + tall.against;
    const height = floor + 10 + room("against") + 22;
    const chart = svg("svg", { width, height });

    for (const { at, label } of monthTicks(start, days, width < 700 ? 6 : 3)) {
      if (at < 0) continue;
      const px = x(at * days);
      if (px + 60 < width) chart.append(svg("text", { class: "faint", x: px, y: axis + 13 }, label));
    }
    const up = (n: number) => axis - 2 - n * BLOCK, down = (n: number) => axis + 18 + n * BLOCK;
    for (const q of written) {
      const week = Math.floor((q.post.date - start) / DAY / 7), high = q.side === "for";
      const tip = high ? up(stacks.for[week]) - 3 : down(stacks.against[week]) + 3;
      const y = high ? room("for") - q.lane * LANE - 6 : floor + 16 + q.lane * LANE;
      const g = svg("g", { class: `quote ${q.side}`, "data-tip": `q${q.i}` });
      if (q.lane >= 0) {
        g.append(svg("line", { x1: q.cx, x2: q.cx, y1: tip, y2: y }));
        g.append(svg("text", { x: q.end ? q.cx - 6 : q.cx + 6, y: y + 4, "text-anchor": q.end ? "end" : "start" }, q.label, svg("tspan", { class: "topic", dx: 5 }, q.about)));
      }
      g.append(svg("circle", { cx: q.cx, cy: tip, r: 3.5 }));
      chart.append(g);
    }
    for (const b of blocks) chart.append(svg("rect", { class: `ruling ${b.side}${b.supreme ? " supreme" : ""}`, "data-tip": `r${b.i}`,
      x: LEFT + b.week * slot + 0.5, width: Math.max(slot - 1, 1), y: b.side === "for" ? up(b.at + 1) : down(b.at), height: BLOCK - 1 }));
    el("court-rulings").querySelector("svg")?.remove();
    el("court-rulings").prepend(chart);
  });
}
