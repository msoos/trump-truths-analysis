import { el, fmt, make, pollChart, type Poll } from "./charts";
import { loadText, type Post } from "./data";

/** His posts about his own ratings, from a hand-edited file. */
export interface Rating { id: string; quote: string; best: boolean; figure?: number; label?: string; row?: number }
interface LookedUp { word: string; article: string; posts: number[]; views: number[]; r: number }

export interface Context {
  approval: { polls: Poll[]; average: [day: string, approve: number, disapprove: number][] };
  weeks: string[];
  looked_up: LookedUp[];
}

const NAMES: Record<string, string> = { nato: "NATO" };
const name = (w: string) => NAMES[w] ?? w[0].toUpperCase() + w.slice(1);
const day = (iso: string, options: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...options });
const weekOf = (iso: string) => `Week of ${day(iso, { day: "numeric", month: "long", year: "numeric" })}`;

/** What a chart needs to show a post and link to it. */
const mark = (post: Post) => ({
  day: new Date(post.date).toISOString().slice(0, 10), url: `https://truthsocial.com/@realDonaldTrump/${post.id}`, text: () => loadText(post),
  head: new Date(post.created_at).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "long", timeStyle: "short" }),
});

export function showApproval({ approval }: Context, ratings: Rating[], posts: Post[]) {
  const byId = new Map(posts.map((p) => [p.id, p]));
  el("ratings-count").textContent = `${ratings.filter((r) => r.best).length} of these ${ratings.length} posts say they are the best ever.`;
  pollChart("polls", approval.polls, approval.average, ratings.map((r) => ({ ...r, ...mark(byId.get(r.id)!), quote: r.quote.split(" […] ")[0] })));
}

/** `missing` are weeks without data. Bars going up and down from a middle line, each side scaled to its own peak. Square roots keep the small weeks visible. */
export function mirror(up: number[], down: number[], missing: number[] = []) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${up.length} 44`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  for (const i of missing) {
    const gap = document.createElementNS(ns, "path");
    gap.setAttribute("class", "missing");
    gap.setAttribute("d", `M${i} 0h1v44h-1z`);
    svg.append(gap);
  }
  for (const [side, values] of [["up", up], ["down", down]] as const) {
    const peak = Math.max(...values) || 1;
    const path = document.createElementNS(ns, "path");
    path.setAttribute("class", side);
    path.setAttribute("d", values.map((v, i) => `M${i + 0.1} 22v${(side === "up" ? -21 : 21) * Math.sqrt(v / peak)}h0.8V22z`).join(""));
    svg.append(path);
  }
  return svg;
}

/** Shows the week under the pointer. The tooltip has to be in `box`. */
export function weekTip(chart: HTMLElement, box: HTMLElement, tip: HTMLElement, weeks: string[], lines: (week: number) => [head: string, line: string]) {
  chart.addEventListener("pointermove", (e) => {
    const area = chart.getBoundingClientRect(), outer = box.getBoundingClientRect();
    const i = Math.max(0, Math.min(weeks.length - 1, Math.floor(((e.clientX - area.left) / area.width) * weeks.length)));
    const [head, line] = lines(i);
    tip.hidden = false;
    tip.replaceChildren(make("strong", {}, head), make("div", {}, line), make("div", { className: "sub" }, weekOf(weeks[i])));
    tip.style.width = "auto";
    tip.style.left = `${Math.max(0, Math.min(e.clientX - outer.left + 12, outer.width - tip.offsetWidth))}px`;
    tip.style.top = `${area.bottom - outer.top + 4}px`;
  });
  chart.addEventListener("pointerleave", () => { tip.hidden = true; });
}

export function weekAxis(weeks: string[]) {
  const starts = weeks.flatMap((w, i) => (i === 0 || w.slice(0, 7) !== weeks[i - 1].slice(0, 7) ? [i] : [])).filter((i) => i === 0 || ["01", "07"].includes(weeks[i].slice(5, 7)));
  return make("div", { className: "mirror-axis" }, ...starts.map((i) => {
    const label = make("span", {}, day(weeks[i], { month: "short", year: "numeric" }));
    label.style.left = `${(100 * i) / weeks.length}%`;
    return label;
  }));
}

export function showLookedUp({ looked_up, weeks }: Context) {
  const tip = make("div", { className: "dot-tip", hidden: true });
  el("looked-up").replaceChildren(...looked_up.map((t) => {
    const chart = make("div", { className: "mirror" }, mirror(t.posts, t.views));
    weekTip(chart, el("looked-up"), tip, weeks, (i) => [`${name(t.word)}: ${fmt(t.posts[i])} ${t.posts[i] === 1 ? "post" : "posts"}`, `${fmt(t.views[i])} views a day`]);
    return make("div", { className: "mirror-row" },
      make("a", { href: `https://en.wikipedia.org/wiki/${t.article}`, target: "_blank", rel: "noopener" }, name(t.word)), chart, make("span", {}, fmt(t.r, 2).replace("-", "−")));
  }), make("div", { className: "mirror-row" }, make("span"), weekAxis(weeks), make("span")), tip);
}
