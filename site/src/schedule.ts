import { el, fmt } from "./charts";
import type { Post } from "./data";
import { link, onWidth, postTip, svg, tips } from "./tips";

type Place = "house" | "home" | "golf" | "us" | "abroad" | "travel";
/** `rate` is posts per 10 waking hours. `days` has [from minute, to minute, place]. */
export interface Schedule { rate: Record<Place, number>; days: Record<string, [number, number, Place][]> }
/** Busy days, from a hand-edited file. `names` says where he was, for places without a name of their own; a list goes by stop. */
export interface Day { date: string; title: string; id: string; label: string; names: Partial<Record<Place, string | string[]>> }

const NAMES: Record<Place, string> = { house: "White House", home: "Mar-a-Lago", golf: "Golf club", us: "Elsewhere in the US", abroad: "Abroad", travel: "Traveling" };
const TITLES = 228, RIGHT = 8, DOT = 3.6, BAR = 18, BIN = 12;

export function showSchedule({ rate, days }: Schedule, picked: Day[], all: Post[]) {
  for (const place of ["travel", "house", "abroad"] as const) el(`rate-${place}`).textContent = fmt(rate[place], 1);
  const byId = new Map(all.map((p) => [p.id, p]));
  tips("busy-days", (id) => ({ nodes: postTip(byId.get(id)!), url: link(byId.get(id)!) }));
  const rows = picked.map((d) => ({ ...d, posts: all.filter((p) => p.date === Date.parse(d.date)).sort((a, b) => a.minute - b.minute) })).sort((a, b) => b.posts.length - a.posts.length);

  onWidth("busy-days", (width) => {
    const narrow = width < 700;
    const left = narrow ? 4 : TITLES;
    const x = (minute: number) => left + (minute / 1440) * (width - left - RIGHT);
    const bin = (narrow ? 2 : 1) * BIN;
    const chart = svg("svg", { width });
    const hours = narrow ? [0, 6, 12, 18] : [0, 3, 6, 9, 12, 15, 18, 21];
    const grid = (top: number, bottom: number) => { for (const h of [6, 12, 18]) chart.append(svg("line", { class: "rule", x1: x(h * 60), x2: x(h * 60), y1: top, y2: bottom })); };
    const clock = (y: number) => { for (const h of hours) chart.append(svg("text", { class: "faint", x: x(h * 60), y }, h === 0 ? "midnight" : h === 12 ? "noon" : `${h % 12} ${h < 12 ? "am" : "pm"}`)); };

    let y = 12;
    clock(y);
    y += narrow ? 30 : 8;

    for (const d of rows) {
      const stack: Record<number, number> = {};
      const dots = d.posts.map((p) => { const at = Math.floor(p.minute / bin); stack[at] = (stack[at] ?? 0) + 1; return { p, cx: x((at + 0.5) * bin), up: stack[at] - 1 }; });
      const room = Math.max(4, ...Object.values(stack)) * 2 * DOT + 4;
      const day = new Date(d.date).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" });
      const bar = y + 8 + room;
      if (narrow) chart.append(svg("text", { class: "name", x: left, y }, d.title, svg("tspan", { class: "faint", dx: 8 }, day)),
        svg("text", { class: "faint", x: width - RIGHT, y, "text-anchor": "end" }, String(d.posts.length)));
      else chart.append(svg("text", { class: "name", x: 0, y: bar - 5 }, d.title), svg("text", { class: "faint", x: 0, y: bar + 13 }, `${day}, ${d.posts.length} posts`));
      grid(y + 8, bar + BAR);
      const stops: Partial<Record<Place, number>> = {};
      for (const [from, to, place] of days[d.date]) {
        const stop = (stops[place] = (stops[place] ?? 0) + 1), given = d.names[place];
        const a = x(from), w = x(to) - a, text = (Array.isArray(given) ? given[stop - 1] : given) ?? NAMES[place];
        chart.append(svg("rect", { class: `place ${place}`, x: a, width: Math.max(w, 0.5), y: bar, height: BAR }));
        if (w > text.length * 6.6 + 8) chart.append(svg("text", { class: "where", x: a + 5, y: bar + 13 }, text));
      }
      for (const { p, cx, up } of dots) {
        const cy = bar - DOT - 1 - up * 2 * DOT;
        chart.append(svg("circle", { class: p.id === d.id ? "claim quoted" : "claim", cx, cy, r: DOT, "data-tip": p.id }));
        if (p.id !== d.id) continue;
        const size = d.label.length * 6.6, right = [cx + 9, cx + 9 + size], before = [cx - 9 - size, cx - 9];
        const free = ([a, b]: number[], line: number) => a > left && b < width && !dots.some((o) => o.cx + DOT > a && o.cx - DOT < b && Math.abs(bar - DOT - 1 - o.up * 2 * DOT - line) < 6 + DOT);
        const spot = [cy, bar - room + 4, bar - 18, bar - 30].flatMap((line) => [{ s: right, line, end: false }, { s: before, line, end: true }]).find(({ s, line }) => line > y + 8 && free(s, line));
        if (spot && spot.line !== cy) chart.append(svg("path", { class: "lead", d: `M${cx} ${cy - DOT}V${spot.line}H${spot.end ? cx - 7 : cx + 7}` }));
        if (spot) chart.append(svg("text", { class: "said", x: spot.end ? cx - 9 : cx + 9, y: spot.line + 4, "text-anchor": spot.end ? "end" : "start" }, d.label));
      }
      y = bar + BAR + (narrow ? 34 : 14);
    }
    y += narrow ? -18 : 2;
    clock(y);
    chart.setAttribute("height", String(y + 8));
    el("busy-days").querySelector("svg")?.remove();
    el("busy-days").prepend(chart);
  });
}
