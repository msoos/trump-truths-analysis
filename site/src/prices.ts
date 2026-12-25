import { el, fmt } from "./charts";
import type { Post } from "./data";
import { DAY, monthTicks } from "./dots";
import { link, onWidth, postTip, svg, tips } from "./tips";

type Name = "gasoline" | "eggs" | "mortgage" | "oil" | "dow";
export type Prices = Record<Name, [day: string, price: number][]>;
/** His posts about a price, from a hand-edited file. `figure` is the one he names, `label` a quote to write in the chart. */
export interface PriceClaim { id: string; price: Name; figure?: number; label?: string }

const PANELS: { name: Name; title: string; unit: (n: number) => string }[] = [
  { name: "gasoline", title: "Gasoline, a gallon", unit: (n) => `$${fmt(n, 2)}` },
  { name: "eggs", title: "Eggs, a dozen", unit: (n) => `$${fmt(n, 2)}` },
  { name: "mortgage", title: "30-year mortgage", unit: (n) => `${fmt(n, 2)}%` },
  { name: "oil", title: "Brent oil, a barrel", unit: (n) => `$${fmt(n)}` },
  { name: "dow", title: "Dow Jones", unit: (n) => fmt(n) },
];
const LEFT = 122, TOP = 22, HEIGHT = 104, GAP = 40, BOTTOM = 24;

export function showPrices(prices: Prices, claims: PriceClaim[], all: Post[]) {
  const byId = new Map(all.map((p) => [p.id, p]));
  const start = Date.parse(prices.dow[0][0]);
  const days = (Math.max(...all.map((p) => p.date)) - start) / DAY + 1;
  const dated = claims.map((c) => ({ ...c, post: byId.get(c.id)! }));
  const real = (name: Name, day: number) => {
    const line = prices[name].map(([d, v]) => [Date.parse(d), v]);
    const after = line.findIndex(([d]) => d >= day);
    if (after < 0) return line[line.length - 1][1];
    if (!after) return line[0][1];
    const [[a, u], [b, v]] = [line[after - 1], line[after]];
    return u + ((v - u) * (day - a)) / (b - a);
  };
  tips("prices-chart", (i) => {
    const c = dated[Number(i)], { unit } = PANELS.find((p) => p.name === c.price)!;
    const note = `${c.figure ? `He names ${unit(c.figure)}. ` : ""}The average was ${unit(real(c.price, c.post.date))}.`;
    return { nodes: postTip(c.post, { note: c.price === "dow" || c.price === "oil" ? note.replace("average", "price") : note, term: c.label?.slice(1, -1) }), url: link(c.post) };
  });
  onWidth("prices-chart", (width) => {
    const narrow = width < 700, left = narrow ? 8 : LEFT, right = narrow ? 58 : 66;
    const height = PANELS.length * (HEIGHT + GAP) + BOTTOM;
    const x = (day: number) => left + ((day - start) / DAY / days) * (width - left - right);
    const chart = svg("svg", { width, height });
    for (const { at, label } of monthTicks(start, days, narrow ? 6 : 3)) {
      if (at < 0) continue;
      const px = Math.round(left + at * (width - left - right)) + 0.5;
      chart.append(svg("line", { class: "rule", x1: px, x2: px, y1: 0, y2: height - BOTTOM }));
      if (px + 50 < width) chart.append(svg("text", { class: "faint", x: px, y: height - 6 }, label));
    }
    PANELS.forEach(({ name, title, unit }, row) => {
      const line = prices[name], mine = dated.map((c, i) => ({ ...c, i })).filter((c) => c.price === name);
      const values = [...line.map((p) => p[1]), ...mine.flatMap((c) => c.figure ?? [])];
      const low = Math.min(...values), high = Math.max(...values);
      const top = row * (HEIGHT + GAP) + TOP;
      const y = (v: number) => top + (1 - (v - low) / (high - low)) * HEIGHT;
      const peak = line.reduce((a, b) => (b[1] > a[1] ? b : a)), last = line[line.length - 1], from = line[0];
      chart.append(svg("text", { class: "name", x: 0, y: narrow ? top - 8 : y(from[1]) - 6 }, title));
      if (!narrow) chart.append(svg("text", { class: "faint", x: left - 6, y: y(from[1]) + 10, "text-anchor": "end" }, unit(from[1])));
      chart.append(svg("path", { class: "price", d: `M${line.map(([d, v]) => `${x(Date.parse(d)).toFixed(1)} ${y(v).toFixed(1)}`).join("L")}` }));
      chart.append(svg("text", { class: "value", x: x(Date.parse(last[0])) + 6, y: y(last[1]) + 4 }, unit(last[1])));
      if (peak !== last && peak !== from && !(narrow && x(Date.parse(peak[0])) < 150)) chart.append(svg("text", { class: "faint", x: x(Date.parse(peak[0])), y: y(peak[1]) - 6, "text-anchor": "middle" }, unit(peak[1])));
      const taken: { from: number; to: number; y: number }[] = [];
      const points = line.map(([d, v]) => [x(Date.parse(d)), y(v)]);
      const crossed = (a: number, b: number, at: number) => {
        for (let px = a; px <= b; px += 4) {
          const k = points.findIndex(([p]) => p >= px);
          if (k < 1) continue;
          const [[x0, y0], [x1, y1]] = [points[k - 1], points[k]];
          if (Math.abs(y0 + ((y1 - y0) * (px - x0)) / (x1 - x0) - at) < 9) return true;
        }
        return false;
      };
      const clear = (a: number, b: number, at: number) => !crossed(a, b, at) && !taken.some((t) => a < t.to && b > t.from && Math.abs(t.y - at) < 14);
      for (const c of mine) {
        const cx = x(c.post.date), actual = y(real(name, c.post.date)), cy = c.figure ? y(c.figure) : actual;
        if (c.figure) chart.append(svg("line", { class: "gap", x1: cx, x2: cx, y1: cy, y2: actual }));
        taken.push({ from: cx - 5, to: cx + 5, y: cy });
      }
      for (const c of mine) {
        const cx = x(c.post.date), actual = y(real(name, c.post.date)), cy = c.figure ? y(c.figure) : actual;
        if (c.label && !narrow) {
          const size = c.label.length * 6.1;
          const spots = [0, 14, -14, 22, -22, 32, -32, 44, -44, 58, -58].flatMap((d) => [cx + 8, cx - 8 - size].map((a) => ({ a, at: cy + d })));
          const spot = spots.find(({ a, at }) => a > left && a + size < width - right && at > top - 14 && at < top + HEIGHT + 16 && clear(a, a + size, at));
          if (spot) {
            taken.push({ from: spot.a, to: spot.a + size, y: spot.at });
            if (Math.abs(spot.at - cy) > 20) chart.append(svg("line", { class: "lead", x1: cx, x2: cx, y1: cy, y2: spot.at }), svg("line", { class: "lead", x1: cx, x2: spot.a > cx ? spot.a - 2 : spot.a + size + 2, y1: spot.at, y2: spot.at }));
            chart.append(svg("text", { class: "said", x: spot.a > cx ? spot.a : cx - 8, y: spot.at + 4, "text-anchor": spot.a > cx ? "start" : "end" }, c.label));
          }
        }
        chart.append(svg("circle", { class: "claim", cx, cy, r: 4, "data-tip": c.i }));
      }
    });
    el("prices-chart").querySelector("svg")?.remove();
    el("prices-chart").prepend(chart);
  });
}
