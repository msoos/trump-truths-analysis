import { el, fmt, golfChart, heatmap, make, pollChart, type Poll } from "./charts";
import { loadText, type Post } from "./data";

/** His posts about his own ratings, from a hand-edited file. */
export interface Rating { id: string; quote: string; best: boolean; figure?: number; label?: string; row?: number }
/** Quotes to write in the golf chart, from a hand-edited file. */
export interface GolfQuote { id: string; label: string; row: number }
interface LookedUp { word: string; article: string; posts: number[]; views: number[]; r: number }

export interface Context {
  approval: { polls: Poll[]; average: [day: string, approve: number, disapprove: number][] };
  golf: { days: number; visits: [day: string, from: number, to: number][]; posts: string[] };
  weeks: string[];
  looked_up: LookedUp[];
  shouted: { months: string[]; words: { word: string; caps: number[]; count: number[] }[] };
}

const NAMES: Record<string, string> = { nato: "NATO" };
const name = (w: string) => NAMES[w] ?? w[0].toUpperCase() + w.slice(1);
const day = (iso: string, options: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...options });
const weekOf = (iso: string) => `Week of ${day(iso, { day: "numeric", month: "long", year: "numeric" })}`;

export function showContext(context: Context) {
  showShouted(context);
  showLookedUp(context);
}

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

export function showGolf({ golf }: Context, quotes: GolfQuote[], all: Post[]) {
  const byId = new Map(all.map((p) => [p.id, p]));
  const quoted = new Map(quotes.map((q) => [q.id, q]));
  el("golf-count").textContent = `He posted ${fmt(golf.posts.length)} times during these ${fmt(golf.visits.length)} visits.`;
  const last = new Date(Math.max(...all.map((p) => p.date))).toISOString().slice(0, 10);
  golfChart("golf-posts", golf.visits, golf.posts.map((id) => {
    const post = byId.get(id)!, q = quoted.get(id);
    return { ...mark(post), hour: post.minute / 60, label: q?.label, row: q?.row, quote: q?.label.slice(1, -1) };
  }), "2025-01-20", last);
}

function showShouted({ shouted: { months, words } }: Context) {
  const labels = months.map((m) => new Date(m).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", year: "numeric" }));
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const text = (caps: number, count: number, when: string): [string, string] => [`${fmt(caps)} times in capitals`, `${when}, out of ${fmt(count)} uses`];
  heatmap("shouted", labels, words.map((w) => w.word.toUpperCase()), words.map((w) => w.caps), {
    cell: (m, w) => text(words[w].caps[m], words[w].count[m], `${words[w].word.toUpperCase()}, ${labels[m]}`),
    column: (m) => text(sum(words.map((w) => w.caps[m])), sum(words.map((w) => w.count[m])), `These words, ${labels[m]}`),
    row: (w) => text(sum(words[w].caps), sum(words[w].count), words[w].word.toUpperCase()),
  }, { left: 104, unit: "times", most: 15 });
}

/** Bars going up and down from a middle line, each side scaled to its own peak. Square roots keep the small weeks visible. */
function mirror(up: number[], down: number[]) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${up.length} 44`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  for (const [side, values] of [["up", up], ["down", down]] as const) {
    const peak = Math.max(...values) || 1;
    const path = document.createElementNS(ns, "path");
    path.setAttribute("class", side);
    path.setAttribute("d", values.map((v, i) => `M${i + 0.1} 22v${(side === "up" ? -21 : 21) * Math.sqrt(v / peak)}h0.8V22z`).join(""));
    svg.append(path);
  }
  return svg;
}

function showLookedUp({ looked_up, weeks }: Context) {
  const tip = make("div", { className: "dot-tip", hidden: true });
  const starts = weeks.flatMap((w, i) => (i === 0 || w.slice(0, 7) !== weeks[i - 1].slice(0, 7) ? [i] : [])).filter((i) => i === 0 || ["01", "07"].includes(weeks[i].slice(5, 7)));
  const axis = make("div", { className: "mirror-axis" }, ...starts.map((i) => {
    const label = make("span", {}, day(weeks[i], { month: "short", year: "numeric" }));
    label.style.left = `${(100 * i) / weeks.length}%`;
    return label;
  }));
  el("looked-up").replaceChildren(...looked_up.map((t) => {
    const chart = make("div", { className: "mirror" }, mirror(t.posts, t.views));
    chart.addEventListener("pointermove", (e) => {
      const box = chart.getBoundingClientRect(), outer = el("looked-up").getBoundingClientRect();
      const i = Math.max(0, Math.min(weeks.length - 1, Math.floor(((e.clientX - box.left) / box.width) * weeks.length)));
      tip.hidden = false;
      tip.replaceChildren(make("strong", {}, `${name(t.word)}: ${fmt(t.posts[i])} ${t.posts[i] === 1 ? "post" : "posts"}`), make("div", {}, `${fmt(t.views[i])} views a day`), make("div", { className: "sub" }, weekOf(weeks[i])));
      tip.style.width = "auto";
      tip.style.left = `${Math.max(0, Math.min(e.clientX - outer.left + 12, outer.width - tip.offsetWidth))}px`;
      tip.style.top = `${box.bottom - outer.top + 4}px`;
    });
    chart.addEventListener("pointerleave", () => { tip.hidden = true; });
    return make("div", { className: "mirror-row" },
      make("a", { href: `https://en.wikipedia.org/wiki/${t.article}`, target: "_blank", rel: "noopener" }, name(t.word)), chart, make("span", {}, fmt(t.r, 2).replace("-", "−")));
  }), make("div", { className: "mirror-row" }, make("span"), axis, make("span")), tip);
}
