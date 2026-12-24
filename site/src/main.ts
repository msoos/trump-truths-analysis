import { el, fmt, heatmap, lines, sparkline } from "./charts";
import { hasText, load, loadPosts, loadText, type Insights, type Orders, type Person, type Post, type Stats, type Term, type Threat, type Words } from "./data";
import { dotPlot } from "./dots";
import { threatPlot } from "./threats";

const TOP: Record<string, number> = { words: 40, phrases: 20 };
const INTERESTING = ["iran", "biden", "tariffs", "russia", "china", "crime", "dumocrats", "ukraine", "israel", "obama", "venezuela", "putin", "epstein", "elon", "zelenskyy"];
const DAY = 86_400_000;
const MAX_COMPARED = 4;
const START = ["iran", "tariffs"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const HOURS = Array.from({ length: 24 }, (_, h) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`);

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const argMax = (a: number[]) => a.indexOf(Math.max(...a));
const percent = (n: number, total: number, digits = 1) => `${fmt((100 * n) / total, digits)}%`;
const hourRange = (h: number) => `${HOURS[h]} to ${HOURS[(h + 1) % 24]}`;
const monthName = (m: string) =>
  new Date(`${m}-15T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const dayName = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric", timeZone: "America/New_York" });
const checked = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)!.value;
const check = (name: string, value: string) => {
  const input = document.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`);
  if (input) input.checked = true;
};
const onChange = (name: string, fn: () => void) =>
  document.querySelectorAll(`input[name="${name}"]`).forEach((i) => i.addEventListener("change", fn));

function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

function setParam(name: string, value: string | null) {
  const url = new URL(location.href);
  if (value) url.searchParams.set(name, value);
  else url.searchParams.delete(name);
  history.replaceState(null, "", url);
}

function monthTicks(start: number, days: number, step: number) {
  const first = new Date(start);
  const ticks = [];
  for (let m = 0; ; m += step) {
    const date = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + m, 1));
    const at = (date.getTime() - start) / DAY / days;
    if (at >= 1) return ticks;
    ticks.push({ at, label: date.toLocaleDateString("en-US", { month: "short", year: m === 0 || date.getUTCMonth() === 0 ? "numeric" : undefined, timeZone: "UTC" }) });
  }
}

function showSource({ source }: Insights) {
  el("updated").textContent = `Last updated ${dayName(source.updated)}.`;
  el("steps").replaceChildren(...source.steps.map((s) => make("tr", {}, make("td", {}, s.label), make("td", {}, fmt(s.truths)))));
  el("cuts").textContent = `${fmt(source.signatures_cut)} signatures and ${source.headlines_cut} headlines were cut from posts that were kept.`;
}

function showWords(data: Words, insights: Insights, posts: Promise<Post[]>, orders: Promise<Orders>) {
  const terms: Record<string, Term[]> = {
    words: data.words.map((w) => ({ ...w, label: w.display })),
    phrases: data.phrases.map((p) => ({ ...p, label: p.display, stop: false })),
  };
  const search = el("search") as HTMLInputElement;
  const filler = el("filler") as HTMLInputElement;
  const months = data.months.map((m) => monthName(m));
  const key = (t: Term) => t.label.toLowerCase();
  const byKey = new Map([...terms.phrases, ...terms.words].map((t) => [key(t), t]));
  const lookup = (s: string) => byKey.get(s.trim().toLowerCase().replaceAll("’", "'"));

  const lookupAll = (list: string[]) => list.map(lookup).filter((t) => t !== undefined);
  const inStart = lookupAll(START);
  const start = inStart.length ? inStart : [terms.words.find((t) => !t.stop)!];
  const interesting = lookupAll(INTERESTING).sort((a, b) => b.count - a.count);

  // The last one was picked last.
  let compared: { term: Term; color: number }[] = [];

  const freeColor = () => [0, 1, 2, 3].find((c) => !compared.some((x) => x.color === c))!;
  const isOn = (term: Term) => compared.some((c) => c.term === term);

  /** Beyond the limit, the oldest one goes. */
  function add(term: Term) {
    if (isOn(term)) return;
    if (compared.length === MAX_COMPARED) compared.shift();
    compared.push({ term, color: freeColor() });
  }

  function toggle(term: Term) {
    if (isOn(term)) compared = compared.filter((c) => c.term !== term);
    else add(term);
    update();
  }

  const atStart = () => compared.length === start.length && compared.every((c, i) => c.term === start[i]);

  const seriesColor = (i: number) => getComputedStyle(document.documentElement).getPropertyValue("--series").split(",")[i].trim();

  /** Marks a word in a list with the color of its line in the trend chart. */
  function markCompared(button: HTMLButtonElement, term: Term) {
    const found = compared.find((c) => c.term === term);
    button.classList.toggle("compared", !!found);
    if (found) {
      button.style.setProperty("--mark", seriesColor(found.color));
      button.style.setProperty("--on-mark", found.color === 1 ? "#191919" : "#ffffff");
    }
    return button;
  }

  function chips() {
    el("chips").replaceChildren(...(compared.length ? compared.map(({ term }) =>
      markCompared(make("button", { type: "button", className: "chip", ariaLabel: `Remove ${term.label}`, onclick: () => toggle(term) }, make("span", {}, `${term.label} ×`)), term))
      : [make("span", { className: "sub" }, "Pick a word to see it here.")]));
    el("chips").scrollLeft = el("chips").scrollWidth;
    el("clear").style.visibility = compared.length ? "visible" : "hidden";
  }

  async function examples() {
    const term = compared.at(-1)?.term;
    el("examples-card").hidden = !term;
    if (!term) return;
    el("examples-title").textContent = `His most liked posts with “${term.label}”`;
    const all = await posts.then((list) => Promise.all(term.examples.map(async (i) => ({ post: list[i], text: await loadText(list[i]) })))).catch(() => null);
    if (compared.at(-1)?.term !== term) return;
    if (!all) {
      el("examples").textContent = "The posts could not be loaded.";
      return;
    }
    el("examples").replaceChildren(...all.map(({ post, text }) => {
      const likes = post.likes === null ? "" : `, ${fmt(post.likes)} likes`;
      return make("article", { className: "post" }, excerpt(text, term.label),
        make("span", { className: "sub" }, `${dayName(post.created_at)}${likes}. `,
          make("a", { href: `https://truthsocial.com/@realDonaldTrump/${post.id}`, target: "_blank", rel: "noopener" }, "Open on Truth Social")));
    }));
  }

  let light: (() => void) | undefined;

  function showDots(all: Post[]) {
    const start = Date.parse(`${data.months[0]}-01T00:00:00Z`);
    const when = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "full", timeStyle: "short" });
    const indexes = (t: Term) => {
      let at = 0;
      return t.posts.map((step) => (at += step));
    };
    const link = (p: Post) => `https://truthsocial.com/@realDonaldTrump/${p.id}`;
    let groups: { term: Term; color: number; dots: number[] }[] = [];

    const tip = (i: number) => {
      const post = all[i];
      const found = groups.findLast((g) => g.dots.includes(i));
      const likes = post.likes === null ? "" : `${fmt(post.likes)} likes${post.ratio === null ? "" : `, ${fmt(post.ratio, post.ratio < 0.1 ? 2 : 1)} times his usual that month`}. `;
      const text = make("p", {}, "Loading…");
      // The delay keeps a sweep over the dots from loading every month.
      setTimeout(async () => {
        if (!text.isConnected) return;
        text.replaceWith(await loadText(post).then((t) => excerpt(t, found?.term.label ?? ""), () => make("p", {}, "The post could not be loaded.")));
      }, hasText(post) ? 0 : 100);
      return [make("strong", {}, when.format(new Date(post.created_at))), text,
        make("span", { className: "sub" }, likes, make("a", { href: link(post), target: "_blank", rel: "noopener" }, "Open on Truth Social"))];
    };
    const open = (i: number) => window.open(link(all[i]), "_blank", "noopener");

    const days = Math.max(...all.map((p) => p.date - start)) / DAY + 1;
    const plots = [dotPlot("dots", {
      points: all.map((p) => ({ x: ((p.date - start) / DAY + 0.5) / days, y: p.minute / 1440 })),
      xTicks: (narrow) => monthTicks(start, days, narrow ? 6 : 3),
      yTicks: [0, 6, 12, 18, 24].map((h) => ({ at: h / 24, label: HOURS[h % 24] })),
      tip, open,
    })];

    const shown = all.filter((p) => p.length && p.likes);
    const scale = (low: number, high: number) => (v: number) => Math.max(0, Math.log(v / low) / Math.log(high / low));
    const x = scale(Math.min(...shown.map((p) => p.length)) / 1.1, Math.max(...shown.map((p) => p.length)) * 1.1);
    // Lower ones are mostly posts archived before the likes came in. They would take up more than half of the chart.
    const FLOOR = 1000;
    const y = scale(FLOOR, Math.max(...shown.map((p) => p.likes!)) * 1.1);
    plots.push(dotPlot("reaction", {
      points: all.map((p) => (p.length && p.likes ? { x: x(p.length), y: 1 - y(p.likes) } : null)),
      xTicks: (narrow) => (narrow ? [10, 100, 1000] : [10, 30, 100, 300, 1000, 3000]).map((n) => ({ at: x(n), label: fmt(n) })),
      yTicks: [FLOOR, 3000, 10_000, 30_000, 100_000].map((n) => ({ at: 1 - y(n), label: fmt(n) })),
      xTitle: "Length of the post, in characters",
      yTitle: "Likes",
      left: 72,
      tip, open,
    }));
    const lengths = all.map((p) => p.length).filter((n) => n).sort((a, b) => a - b);
    el("reaction-sub").textContent = `Half of his posts are under ${fmt(lengths[Math.floor(lengths.length / 2)])} characters; the longest has ${fmt(lengths[lengths.length - 1])}. Both scales are logarithmic; the ${shown.filter((p) => p.likes! < FLOOR).length} posts with under ${fmt(FLOOR)} likes are on the bottom line.`;

    el("dots-hint").textContent = matchMedia("(hover: hover)").matches ? "Point at a dot to read the post, click to open it." : "Tap a dot to read the post.";
    light = () => {
      groups = compared.map((c) => ({ ...c, dots: indexes(c.term) }));
      for (const highlight of plots) highlight(groups);
      for (const id of ["dots-legend", "reaction-legend"]) el(id).replaceChildren(...compared.flatMap(({ term, color }) => {
        const dot = make("i");
        dot.style.background = seriesColor(color);
        return [make("span", { className: "key" }, dot, `“${term.label}” in ${fmt(term.truths)}`), " "];
      }));
    };
    light();
  }

  let lightOrders: (() => void) | undefined;

  /** On the same time axis as the posts above, the orders of a day hang below each other. The many of the first day fold to the left, where nothing can be. */
  function showOrders({ orders, about }: Orders, all: Post[]) {
    const STEP = 4.5;
    const start = Date.parse(`${data.months[0]}-01T00:00:00Z`);
    const days = Math.max(...all.map((p) => p.date - start)) / DAY + 1;
    const onDay: Record<string, number> = {};
    const row = orders.map((o) => (onDay[o.date] = (onDay[o.date] ?? 0) + 1) - 1);
    const first = orders[0].date;
    const rows = Math.max(2, ...Object.entries(onDay).filter(([date]) => date !== first).map(([, n]) => n));
    el("orders").style.height = `${(rows - 1) * STEP + 22}px`;
    el("orders").hidden = el("orders-text").hidden = false;
    const day = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" });
    const highlight = dotPlot("orders", {
      points: orders.map((o, i) => ({ x: ((Date.parse(o.date) - start) / DAY + 0.5) / days, y: (row[i] % rows) / (rows - 1), shift: -STEP * Math.floor(row[i] / rows) })),
      xTicks: () => [], yTicks: [], strip: true,
      note: { under: onDay[first] - 1, text: `${onDay[first]} on his first day` },
      tip: (i) => [make("strong", {}, day.format(new Date(orders[i].date))), make("p", {}, orders[i].title),
        make("span", { className: "sub" }, orders[i].proclamation ? "Proclamation. " : "Executive order. ", make("a", { href: orders[i].url, target: "_blank", rel: "noopener" }, "Open in the Federal Register"))],
      open: (i) => window.open(orders[i].url, "_blank", "noopener"),
    });
    lightOrders = () => {
      highlight(compared.map((c) => ({ color: c.color, dots: about[key(c.term)] ?? [] })));
      el("orders-legend").replaceChildren(...compared.flatMap(({ term, color }) => {
        const dot = make("i");
        dot.style.background = seriesColor(color);
        return [make("span", { className: "key" }, dot, `${fmt(about[key(term)]?.length ?? 0)} about “${term.label}”`), " "];
      }));
    };
    lightOrders();
  }

  const rate = (t: Term, i: number) => (10000 * t.monthly[i]) / data.month_words[i];

  function detail() {
    const { term } = compared[0] ?? {};
    el("trend-sub").textContent = "Uses per 10,000 words he wrote that month."
      + (term && compared.length === 1 ? ` ${fmt(term.count)} uses in ${fmt(term.truths)} posts overall.` : "");
    lines("trend", months, compared.map((c) => ({ name: c.term.label, color: c.color, values: months.map((_, i) => rate(c.term, i)) })),
      (i) => compared.map(({ term: t }) =>
        [`${compared.length > 1 ? `${t.label}: ` : ""}${fmt(rate(t, i), 1)} per 10,000 words`, `${months[i]}, used ${fmt(t.monthly[i])} times`]));
    void examples();
  }

  function ranking() {
    const kind = checked("kind");
    const query = search.value.trim().toLowerCase().replaceAll("’", "'");
    const wantFiller = filler.checked || query !== "";
    const found = terms[kind].filter((t) => (wantFiller || !t.stop) && key(t).includes(query));
    const exact = found.findIndex((t) => key(t) === query);
    if (exact > 0) found.unshift(...found.splice(exact, 1));
    const top = found.slice(0, TOP[kind]);

    el("filler-label").hidden = kind === "phrases";
    el("ranking-title").textContent = query ? `${kind === "words" ? "Words" : "Phrases"} containing “${query}”` : `His top ${top.length} ${kind}`;
    el("ranking-sub").textContent = "By number of uses. Each line shows use over time, scaled to its own peak. Click words to compare them.";
    el("ranking").hidden = top.length === 0;
    el("no-match").hidden = top.length > 0;
    el("no-match").textContent = kind === "words"
      ? "No match. Only words used at least 5 times are listed."
      : "No match. Only phrases used at least 20 times are listed.";
    if (!top.length) return;

    const focused = [...el("ranking").children].indexOf(document.activeElement!);
    el("ranking").className = `ranking ${kind}`;
    el("ranking").replaceChildren(...top.map((t) => markCompared(make("button", { type: "button", ariaPressed: String(isOn(t)),
      title: `In ${fmt(t.truths)} posts`, onclick: () => toggle(t) }, make("span", {}, t.label), make("span", {}, fmt(t.count)), trendLine(t)), t)));
    if (focused >= 0) (el("ranking").children[focused] as HTMLElement | undefined)?.focus({ preventScroll: true });
  }

  function trendLine(t: Term) {
    const rates = months.map((_, i) => rate(t, i));
    return sparkline(rates, argMax(rates));
  }

  function sparks() {
    const focused = [...el("interesting").children].indexOf(document.activeElement!);
    el("interesting").replaceChildren(
      make("div", { className: "spark-row sub" }, make("span", {}, "Word"), make("span", {}, "Uses"),
        make("span", { className: "span" }, make("span", {}, months[0]), make("span", {}, months[months.length - 1])), make("span", {}, "Peak")),
      ...interesting.map((t) => {
        const rates = months.map((_, i) => rate(t, i));
        const peak = argMax(rates);
        return markCompared(make("button", { type: "button", className: "spark-row", ariaPressed: String(isOn(t)),
          title: `${months[peak]}: used ${fmt(t.monthly[peak])} times`, onclick: () => toggle(t) },
          make("span", {}, t.label), make("span", {}, fmt(t.count)), trendLine(t),
          make("span", {}, fmt(rates[peak], 1), make("small", {}, ` ${months[peak]}`))), t);
      }));
    if (focused >= 0) (el("interesting").children[focused] as HTMLElement | undefined)?.focus({ preventScroll: true });
  }

  function update() {
    chips();
    light?.();
    lightOrders?.();
    detail();
    ranking();
    sparks();
    for (const { term, button } of monthButtons) markCompared(button, term);
    setParam("terms", atStart() || !compared.length ? null : compared.map((c) => key(c.term)).join(","));
  }

  const monthButtons: { term: Term; button: HTMLButtonElement }[] = [];

  function showMonths() {
    el("months").replaceChildren(...insights.months.map((m) => make("div", {}, make("dt", {}, monthName(m.month)),
      make("dd", {}, ...m.words.flatMap((w) => {
        const term = byKey.get(w);
        if (!term) return [];
        const button = make("button", { type: "button", onclick: () => toggle(term) }, term.label);
        monthButtons.push({ term, button });
        return [button];
      })))));
  }

  (new URLSearchParams(location.search).get("terms") ?? "").split(",").map(lookup).forEach((t) => t && add(t));
  if (!compared.length) start.forEach(add);
  if (terms.phrases.includes(compared[0].term)) check("kind", "phrases");

  el("clear").addEventListener("click", () => { compared = []; update(); });
  search.addEventListener("input", ranking);
  filler.addEventListener("change", ranking);
  onChange("kind", () => { search.value = ""; ranking(); });
  showMonths();
  update();
  Promise.all([orders, posts]).then(([o, all]) => showOrders(o, all), () => {});
  posts.then(showDots, () => { el("dots").textContent = "The posts could not be loaded."; });
}

/** The part of a post around the term, with the term marked. */
function excerpt(text: string, term: string): HTMLElement {
  const pattern = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll("'", "['’]").replace(/\s+/g, "\\s+");
  const m = new RegExp(`(?<![\\p{L}\\d])${pattern}(?![\\p{L}\\d])`, "iu").exec(text);
  const at = m?.index ?? 0;
  const end = at + (m?.[0].length ?? 0);
  const from = at < 200 ? 0 : text.lastIndexOf(" ", at - 140) + 1;
  const cut = text.indexOf(" ", Math.max(end, from + 340));
  const to = cut < 0 ? text.length : cut;
  return make("p", {}, from ? "… " : "", text.slice(from, at), m ? make("mark", {}, m[0]) : "", text.slice(end, to), to < text.length ? " …" : "");
}

function showThreats(threats: Threat[], all: Post[], { orders }: Orders, firstMonth: string) {
  const start = Date.parse(`${firstMonth}-01T00:00:00Z`);
  const days = Math.max(...all.map((p) => p.date - start)) / DAY + 1;
  const at = (date: number) => ((date - start) / DAY + 0.5) / days;
  const byId = new Map(all.map((p) => [p.id, p]));
  const day = (date: string) => new Date(date).toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const link = (href: string, text: string) => make("a", { href, target: "_blank", rel: "noopener" }, text);
  const rows = threats.map((t) => ({ ...t, said: t.posts.map((id) => byId.get(id)!) })).sort((a, b) => a.said[0].created_at.localeCompare(b.said[0].created_at));

  for (const o of ["came", "partly", "no", "open"]) el(`count-${o}`).textContent = fmt(threats.filter((t) => t.outcome === o).length);

  threatPlot("threats", rows.map((t) => ({
    label: t.label, result: t.result, outcome: t.outcome, said: t.said.map((p) => at(p.date)),
    due: t.due ? at(Date.parse(t.due)) : undefined, end: t.end ? at(Date.parse(t.end)) : undefined,
    tip: (full) => {
      const dates = [`Said ${t.said.map((p) => dayName(p.created_at)).join(" and ")}`, t.due && `for ${day(t.due)}`, t.end && `began ${day(t.end)}`].filter(Boolean).join(", ");
      const head = [make("strong", {}, `${t.label}: ${t.result}`), make("p", { className: "sub" }, `${dates}. ${t.note} `,
        ...(t.source ? [link(t.source, "Open the withdrawal")] : []))];
      if (!full) return [...head, make("span", { className: "sub" }, `Click to read his ${t.said.length > 1 ? "posts" : "post"}${t.orders ? ` and the ${t.orders.length > 1 ? "orders" : "order"}` : ""}.`)];
      return [...head, ...t.said.map((p) => {
        const text = make("p", {}, "Loading…");
        loadText(p).then((s) => { text.textContent = s; }, () => { text.textContent = "The post could not be loaded."; });
        return make("article", {}, text, make("span", { className: "sub" }, `${dayName(p.created_at)}. `, link(`https://truthsocial.com/@realDonaldTrump/${p.id}`, "Open on Truth Social")));
      }), ...(t.orders ?? []).map(({ url, quote }) => {
        const order = orders.find((o) => o.url === url)!;
        return make("article", {}, make("strong", {}, order.title), ...(quote ? [make("p", {}, quote)] : []),
          make("span", { className: "sub" }, `${order.proclamation ? "Proclamation" : "Executive order"}, signed ${day(order.date)}. `, link(url, "Open in the Federal Register")));
      })];
    },
  })), (narrow) => monthTicks(start, days, narrow ? 6 : 3));
}

function showPeople(people: Person[], all: Post[], firstMonth: string) {
  const start = Date.parse(`${firstMonth}-01T00:00:00Z`);
  const days = Math.max(...all.map((p) => p.date - start)) / DAY + 1;
  const byId = new Map(all.map((p) => [p.id, p]));
  const row = (i: number) => (i + 0.5) / people.length;
  const dots = people.flatMap((person, i) => {
    const sameDay: Record<number, number> = {};
    return (["neutral", "harsh", "kind"] as const).flatMap((tone) => person[tone].map((id) => {
      const post = byId.get(id)!;
      sameDay[post.date] = (sameDay[post.date] ?? 0) + 1;
      return { person, post, tone, x: ((post.date - start) / DAY + 0.5) / days, y: row(i), shift: 5 * (sameDay[post.date] - 1) };
    }));
  });
  const link = (i: number) => `https://truthsocial.com/@realDonaldTrump/${dots[i].post.id}`;
  el("people").style.height = `${people.length * 24 + 32}px`;
  const highlight = dotPlot("people", {
    points: dots,
    xTicks: (narrow) => monthTicks(start, days, narrow ? 6 : 3),
    yTicks: people.map((p, i) => ({ at: row(i), label: p.label })),
    asides: people.map((p) => `“${p.quote}”`),
    left: 78,
    large: true,
    tip: (i) => {
      const text = make("p", {}, "Loading…");
      loadText(dots[i].post).then((s) => text.replaceWith(excerpt(s, dots[i].person.label)), () => { text.textContent = "The post could not be loaded."; });
      return [make("strong", {}, `${dots[i].person.name}, ${dayName(dots[i].post.created_at)}`), text,
        make("span", { className: "sub" }, make("a", { href: link(i), target: "_blank", rel: "noopener" }, "Open on Truth Social"))];
    },
    open: (i) => window.open(link(i), "_blank", "noopener"),
  });
  const of = (tone: string) => dots.flatMap((d, i) => (d.tone === tone ? [i] : []));
  highlight([{ color: 0, dots: of("harsh") }, { color: 2, dots: of("kind") }]);
}

function showTiming({ truths, weekday_hour }: Stats) {
  const byHour = HOURS.map((_, h) => sum(weekday_hour.map((d) => d[h])));
  const byDay = weekday_hour.map(sum);
  heatmap("heatmap", HOURS, DAYS.map((d) => d.slice(0, 3)), weekday_hour, {
    cell: (h, d) => [`${fmt(weekday_hour[d][h])} posts`, `${DAYS[d]}, ${hourRange(h)}`],
    column: (h) => [`${fmt(byHour[h])} posts`, `${hourRange(h)}, ${percent(byHour[h], truths)} of posts`],
    row: (d) => [`${fmt(byDay[d])} posts`, `${DAYS[d]}, ${percent(byDay[d], truths)} of posts`],
  });
}

// The charts above a linked headline get their height late, so stay on it until the reader moves.
if (location.hash) {
  const stay = new ResizeObserver(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
  stay.observe(document.body);
  for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) addEventListener(type, () => stay.disconnect(), { once: true, passive: true });
}

try {
  const posts = loadPosts();
  posts.catch(() => {});
  const orders = load<Orders>("orders");
  orders.catch(() => {});
  const [words, stats, insights] = await Promise.all([load<Words>("words"), load<Stats>("stats"), load<Insights>("insights")]);
  showSource(insights);
  showWords(words, insights, posts, orders);
  showTiming(stats);
  Promise.all([load<Person[]>("people"), posts]).then(([p, all]) => showPeople(p, all, words.months[0]), () => { el("people-section").hidden = true; });
  Promise.all([load<Threat[]>("threats"), posts, orders]).then(([t, all, o]) => showThreats(t, all, o, words.months[0]), () => { el("threats-section").hidden = true; });
} catch (e) {
  console.error(e);
  el("error").textContent = "The data could not be loaded. The site has to be opened through a web server, not as a local file.";
  el("error").hidden = false;
}
