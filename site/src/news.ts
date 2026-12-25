import { el, fmt, make } from "./charts";
import { mirror, weekAxis, weekTip } from "./context";
import { svg } from "./tips";

/** `around` of a topic is its coverage on each day from a week before to a week after his posts, 1 being the average of those days. */
interface Topic { name: string; days: number; around: number[]; posts: number[]; news: (number | null)[] }
export interface News { weeks: string[]; around: number[]; topics: Topic[] }

const HARDLY = 1.1;
const W = 230, H = 44;
const times = (n: number) => `${fmt(n, 1)}×`;

export function showNews({ weeks, around, topics }: News) {
  const box = el("news-rows"), tip = make("div", { className: "dot-tip", hidden: true });
  const zero = around.indexOf(0);
  const all = topics.flatMap((t) => t.around), low = Math.min(...all), high = Math.max(...all);
  const x = (i: number) => 5 + (i / (around.length - 1)) * (W - 10);
  const y = (v: number) => 4 + (1 - (v - low) / (high - low)) * (H - 8);
  const when = (n: number) => (n === 0 ? "the day he posts" : `${Math.abs(n)} ${Math.abs(n) === 1 ? "day" : "days"} ${n < 0 ? "before" : "after"}`);

  const line = (t: Topic) => {
    const path = (from: number, to: number) => `M${t.around.slice(from, to + 1).map((v, i) => `${x(from + i).toFixed(1)} ${y(v).toFixed(1)}`).join("L")}`;
    const chart = make("div", { className: "around" });
    const dot = svg("circle", { class: "at", r: 3.5, visibility: "hidden" });
    chart.append(svg("svg", { viewBox: `0 0 ${W} ${H}` },
      svg("line", { class: "rule", x1: 0, x2: W, y1: y(1), y2: y(1) }), svg("line", { class: "rule", x1: x(zero), x2: x(zero), y1: 0, y2: H }),
      svg("path", { class: "before", d: path(0, zero) }), svg("path", { class: "after", d: path(zero, around.length - 1) }),
      svg("circle", { cx: x(zero), cy: y(t.around[zero]), r: 3 }), dot));
    chart.addEventListener("pointermove", (e) => {
      const area = chart.getBoundingClientRect(), outer = box.getBoundingClientRect();
      const i = Math.max(0, Math.min(around.length - 1, Math.round((((e.clientX - area.left) / area.width) * W - 5) / ((W - 10) / (around.length - 1)))));
      dot.setAttribute("cx", String(x(i)));
      dot.setAttribute("cy", String(y(t.around[i])));
      dot.setAttribute("visibility", "visible");
      tip.hidden = false;
      tip.style.width = "auto";
      tip.replaceChildren(make("strong", {}, `${t.name}, ${when(around[i])}`), make("div", {}, `${fmt(t.around[i], 2)} times the usual coverage`), make("div", { className: "sub" }, `Average of ${fmt(t.days)} days with posts`));
      tip.style.left = `${Math.max(0, Math.min(e.clientX - outer.left + 12, outer.width - tip.offsetWidth))}px`;
      tip.style.top = `${area.bottom - outer.top + 4}px`;
    });
    chart.addEventListener("pointerleave", () => { tip.hidden = true; dot.setAttribute("visibility", "hidden"); });
    return chart;
  };

  const short = (n: number) => (n === 0 ? "same day" : n === 1 ? "next day" : when(n));
  const peak = (t: Topic) => t.around.indexOf(Math.max(...t.around));
  const top = (t: Topic) => t.around[peak(t)];
  const soon = topics.filter((t) => top(t) >= HARDLY && [0, 1].includes(around[peak(t)]));
  const early = topics.filter((t) => top(t) >= HARDLY && around[peak(t)] < 0);
  el("news-count").textContent = `For ${fmt(soon.length)} of these ${fmt(topics.length)} topics, coverage peaks the day he posts or the day after${early.length ? `; for ${fmt(early.length)}, before he posts` : ""}.`;

  const heading = make("div", { className: "news-row head" }, make("span"),
    make("div", { className: "around-axis" }, make("span", {}, "a week before"), make("span", {}, "he posts"), make("span", {}, "a week after")), make("span", {}, "at its peak"), make("span", {}, "week by week"));
  box.replaceChildren(heading, ...[...topics].sort((a, b) => top(b) - top(a)).map((t) => {
    const chart = make("div", { className: "mirror" }, mirror(t.posts, t.news.map((n) => n ?? 0), t.news.flatMap((n, i) => (n === null ? [i] : []))));
    weekTip(chart, box, tip, weeks, (i) => [`${t.name}: ${fmt(t.posts[i])} ${t.posts[i] === 1 ? "post" : "posts"}`, t.news[i] === null ? "no news data" : `in ${fmt(t.news[i], 2)}% of US online news`]);
    return make("div", { className: "news-row" }, make("span", {}, t.name), line(t),
      make("span", { className: "sub" }, ...(top(t) < HARDLY ? ["hardly changes"] : [make("strong", {}, times(top(t))), ` ${short(around[peak(t)])}`])), chart);
  }), make("div", { className: "news-row" }, make("span"), make("span"), make("span"), weekAxis(weeks)), tip);
  const gap = topics[0].news.flatMap((n, i) => (n === null ? [i] : []));
  if (!gap.length) return;
  const label = make("span", { className: "no-data" }, "no data");
  label.style.left = `${(50 * (gap[0] + gap[gap.length - 1] + 1)) / weeks.length}%`;
  box.querySelector(".mirror")!.append(label);
}
