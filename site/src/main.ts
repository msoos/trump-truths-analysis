import { columns, el, endLabels, fmt, heatmap, lines, ratioBars, sparkline } from "./charts";
import { hasText, load, loadPosts, loadText, type Insights, type Post, type Stats, type Term, type Timing, type Words } from "./data";
import { dotPlot } from "./dots";

const TOP: Record<string, number> = { words: 40, phrases: 20 };
const INTERESTING = ["iran", "biden", "tariffs", "russia", "china", "crime", "dumocrats", "ukraine", "israel", "obama", "venezuela", "putin", "epstein", "elon", "zelenskyy"];
const MAX_COMPARED = 4;
// The site opens on the first one.
const COMBOS = [["iran", "tariffs"], ["putin", "zelenskyy", "ukraine"], ["democrats", "dumocrats"], ["tariffs", "china", "canada"]];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const HOURS = Array.from({ length: 24 }, (_, h) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`);

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const argMax = (a: number[]) => a.indexOf(Math.max(...a));
const percent = (n: number, total: number, digits = 1) => `${fmt((100 * n) / total, digits)}%`;
const times = (n: number) => `${fmt(n, 2)}×`;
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

/** Names a busiest or quietest day only if it clearly stands out. */
function weekdayTitle(byDay: number[]): string {
  const [low, nextLow] = [...byDay].sort((a, b) => a - b);
  const [high, nextHigh] = [...byDay].sort((a, b) => b - a);
  const quiet = low < 0.95 * nextLow, busy = high > 1.05 * nextHigh;
  const lowDay = DAYS[byDay.indexOf(low)], highDay = DAYS[byDay.indexOf(high)];
  if (quiet && busy) return `${lowDay} is his quietest day, ${highDay} his busiest`;
  if (quiet) return `${lowDay} is his quietest day`;
  return busy ? `${highDay} is his busiest day` : "He posts about equally on all days";
}

/** The busiest morning and afternoon hours, each only if it clearly stands out. */
const peakHours = (byHour: number[]) => [0, 12].flatMap((from) => {
  const half = byHour.slice(from, from + 12);
  const [high, next] = [...half].sort((a, b) => b - a);
  return high > 1.05 * next ? [from + half.indexOf(high)] : [];
});
const peakNames = (byHour: number[]) => peakHours(byHour).map((h) => HOURS[h]).join(" and ");
const hourTotals = (t: Timing) => HOURS.map((_, h) => sum(t.weekday_hour.map((d) => d[h])));
const rangeName = (b: { from: number; to: number | null }) =>
  b.to === null ? `${fmt(b.from)}+` : b.from === 1 ? `Under ${b.to + 1}` : `${fmt(b.from)}–${fmt(b.to)}`;

function showSource({ source }: Insights) {
  el("updated").textContent = `Last updated ${dayName(source.updated)}.`;
  el("steps").replaceChildren(...source.steps.map((s) => make("tr", {}, make("td", {}, s.label), make("td", {}, fmt(s.truths)))));
  el("cuts").textContent = `${fmt(source.signatures_cut)} signatures and ${source.headlines_cut} headlines were cut from posts that were kept.`;
}

function showWords(data: Words, insights: Insights, posts: Promise<Post[]>) {
  const terms: Record<string, Term[]> = {
    words: data.words.map((w) => ({ ...w, label: w.display })),
    phrases: data.phrases.map((p) => ({ ...p, label: p.display, stop: false })),
  };
  const search = el("search") as HTMLInputElement;
  const filler = el("filler") as HTMLInputElement;
  const compareTerm = el("compare-term") as HTMLInputElement;
  const months = data.months.map((m) => monthName(m));
  const key = (t: Term) => t.label.toLowerCase();
  const byKey = new Map([...terms.phrases, ...terms.words].map((t) => [key(t), t]));
  const lookup = (s: string) => byKey.get(s.trim().toLowerCase().replaceAll("’", "'"));

  const lookupAll = (list: string[]) => list.map(lookup).filter((t) => t !== undefined);
  const inStart = lookupAll(COMBOS[0]);
  const start = inStart.length ? inStart : [terms.words.find((t) => !t.stop)!];
  const interesting = lookupAll(INTERESTING).sort((a, b) => b.count - a.count);

  let compared: { term: Term; color: number }[] = [];
  let active = 0;

  const freeColor = () => [0, 1, 2, 3].find((c) => !compared.some((x) => x.color === c))!;

  function add(term: Term) {
    const at = compared.findIndex((c) => c.term === term);
    if (at >= 0) active = at;
    else if (compared.length < MAX_COMPARED) active = compared.push({ term, color: freeColor() }) - 1;
  }

  const atStart = () => compared.length === start.length && compared.every((c, i) => c.term === start[i]);

  /** Replaces the active term, so the others stay in the comparison, except in the view the site opens with. */
  function select(term: Term) {
    const at = compared.findIndex((c) => c.term === term);
    if (at >= 0) active = at;
    else if (atStart()) {
      compared = [];
      add(term);
    } else if (compared.length) compared[active] = { term, color: compared[active].color };
    else add(term);
  }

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
    el("chips").replaceChildren(...(compared.length < 2 ? [] : compared.map(({ term, color }, i) => {
      const dot = make("i");
      dot.style.background = seriesColor(color);
      return make("span", { className: i === active ? "chip active" : "chip" },
        make("button", { type: "button", onclick: () => { active = i; update(); } }, dot, term.label),
        make("button", { type: "button", ariaLabel: `Remove ${term.label}`, onclick: () => {
          compared.splice(i, 1);
          active = Math.min(active > i ? active - 1 : active, compared.length - 1);
          update();
        } }, "×"));
    })));
  }

  async function examples(term: Term) {
    el("examples-title").textContent = `His most liked posts with “${term.label}”`;
    const all = await posts.then((list) => Promise.all(term.examples.map(async (i) => ({ post: list[i], text: await loadText(list[i]) })))).catch(() => null);
    if (compared[active].term !== term) return;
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

    const highlight = dotPlot("dots", all.map((p) => ({ day: (p.date - start) / 86_400_000, minute: p.minute })), start, (i) => {
      const post = all[i];
      const found = groups.findLast((g) => g.dots.includes(i));
      const likes = post.likes === null ? "" : `${fmt(post.likes)} likes. `;
      const text = make("p", {}, "Loading…");
      // The delay keeps a sweep over the dots from loading every month.
      setTimeout(async () => {
        if (!text.isConnected) return;
        text.replaceWith(await loadText(post).then((t) => excerpt(t, found?.term.label ?? ""), () => make("p", {}, "The post could not be loaded.")));
      }, hasText(post) ? 0 : 100);
      return [make("strong", {}, when.format(new Date(post.created_at))), text,
        make("span", { className: "sub" }, likes, make("a", { href: link(post), target: "_blank", rel: "noopener" }, "Open on Truth Social"))];
    }, (i) => window.open(link(all[i]), "_blank", "noopener"));

    el("dots-hint").textContent = matchMedia("(hover: hover)").matches ? "Point at a dot to read the post, click to open it." : "Tap a dot to read the post.";
    light = () => {
      // The active word goes last, so that it is drawn on top.
      groups = compared.map((c) => ({ ...c, dots: indexes(c.term) }));
      groups.push(...groups.splice(active, 1));
      highlight(groups);
      el("dots-legend").replaceChildren(...compared.flatMap(({ term, color }) => {
        const dot = make("i");
        dot.style.background = seriesColor(color);
        return [make("span", { className: "key" }, dot, `“${term.label}” in ${fmt(term.truths)}`), " "];
      }));
    };
    light();
  }

  const rate = (t: Term, i: number) => (10000 * t.monthly[i]) / data.month_words[i];

  function detail() {
    const { term } = compared[active];
    el("trend-title").textContent = `${compared.map((c) => `“${c.term.label}”`).join(", ")} over time`;
    el("trend-sub").textContent = "Uses per 10,000 words he wrote that month."
      + (compared.length === 1 ? ` ${fmt(term.count)} uses in ${fmt(term.truths)} posts overall.` : "");
    lines("trend", months, compared.map((c) => ({ name: c.term.label, color: c.color, values: months.map((_, i) => rate(c.term, i)) })),
      (i) => compared.map(({ term: t }) =>
        [`${compared.length > 1 ? `${t.label}: ` : ""}${fmt(rate(t, i), 1)} per 10,000 words`, `${months[i]}, used ${fmt(t.monthly[i])} times`]));
    void examples(term);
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
    el("ranking-sub").textContent = "By number of uses. Each line shows use over time, scaled to its own peak. Click one for details.";
    el("ranking").hidden = top.length === 0;
    el("no-match").hidden = top.length > 0;
    el("no-match").textContent = kind === "words"
      ? "No match. Only words used at least 5 times are listed."
      : "No match. Only phrases used at least 20 times are listed.";
    if (!top.length) return;

    const focused = el("ranking").contains(document.activeElement);
    el("ranking").className = `ranking ${kind}`;
    el("ranking").replaceChildren(...top.map((t) => markCompared(make("button", { type: "button", ariaPressed: String(t === compared[active].term),
      title: `In ${fmt(t.truths)} posts`, onclick: () => { select(t); update(); } }, make("span", {}, t.label), make("span", {}, fmt(t.count)), trendLine(t)), t)));
    if (focused) el("ranking").querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  }

  function trendLine(t: Term) {
    const rates = months.map((_, i) => rate(t, i));
    return sparkline(rates, argMax(rates));
  }

  function sparks() {
    const focused = el("interesting").contains(document.activeElement);
    el("interesting").replaceChildren(
      make("div", { className: "spark-row sub" }, make("span", {}, "Word"), make("span", {}, "Uses"),
        make("span", { className: "span" }, make("span", {}, months[0]), make("span", {}, months[months.length - 1])), make("span", {}, "Peak")),
      ...interesting.map((t) => {
        const rates = months.map((_, i) => rate(t, i));
        const peak = argMax(rates);
        return markCompared(make("button", { type: "button", className: "spark-row", ariaPressed: String(t === compared[active].term),
          title: `${months[peak]}: used ${fmt(t.monthly[peak])} times`, onclick: () => { select(t); update(); } },
          make("span", {}, t.label), make("span", {}, fmt(t.count)), trendLine(t),
          make("span", {}, fmt(rates[peak], 1), make("small", {}, ` ${months[peak]}`))), t);
      }));
    if (focused) el("interesting").querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  }

  function update() {
    chips();
    light?.();
    detail();
    ranking();
    sparks();
    for (const { term, button } of monthButtons) markCompared(button, term);
    setParam("terms", atStart() ? null : compared.map((c) => key(c.term)).join(","));
  }

  const monthButtons: { term: Term; button: HTMLButtonElement }[] = [];

  function showMonths() {
    el("months").replaceChildren(...insights.months.map((m) => make("div", {}, make("dt", {}, monthName(m.month)),
      make("dd", {}, ...m.words.flatMap((w) => {
        const term = byKey.get(w);
        if (!term) return [];
        const button = make("button", { type: "button", onclick: () => { select(term); update(); } }, term.label);
        monthButtons.push({ term, button });
        return [button];
      })))));
  }

  (new URLSearchParams(location.search).get("terms") ?? "").split(",").map(lookup).forEach((t) => t && add(t));
  if (!compared.length) start.forEach(add);
  active = 0;
  if (terms.phrases.includes(compared[0].term)) check("kind", "phrases");

  el("terms").replaceChildren(...[...terms.words.filter((t) => !t.stop).slice(0, 300), ...terms.phrases].map((t) => make("option", { value: t.label })));
  search.addEventListener("input", ranking);
  filler.addEventListener("change", ranking);
  onChange("kind", () => { search.value = ""; ranking(); });
  el("compare").addEventListener("submit", (e) => {
    e.preventDefault();
    const term = lookup(compareTerm.value);
    const full = compared.length === MAX_COMPARED;
    el("compare-note").textContent = !compareTerm.value.trim() ? "" : !term ? `No data for “${compareTerm.value.trim()}”. Check the spelling. Words used fewer than 5 times are left out.`
      : full ? `Up to ${MAX_COMPARED} at a time. Remove one first.` : "";
    if (!term || full) return;
    add(term);
    compareTerm.value = "";
    update();
  });
  for (const found of COMBOS.map(lookupAll)) {
    el("combos").append(make("button", { type: "button", className: "plain", onclick: () => {
      compared = [];
      found.forEach(add);
      active = 0;
      update();
    } }, found.map((t) => t.label).join(", ")));
  }
  showMonths();
  update();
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

function showTiming(stats: Stats) {
  function render() {
    const which = checked("posts") as "own" | "all";
    const t: Timing = stats.timing[which];
    const byHour = hourTotals(t);
    const byDay = t.weekday_hour.map(sum);
    el("posts-note").textContent = which === "own"
      ? `${fmt(t.truths)} posts`
      : `${fmt(t.truths)} posts, including reposts, headlines, endorsements and posts with only media or links`;

    const peaks = peakNames(byHour);
    el("heatmap-title").textContent = weekdayTitle(byDay) + (peaks && `; he posts most around ${peaks}`);
    heatmap("heatmap", HOURS, DAYS.map((d) => d.slice(0, 3)), t.weekday_hour, {
      cell: (h, d) => [`${fmt(t.weekday_hour[d][h])} posts`, `${DAYS[d]}, ${hourRange(h)}`],
      column: (h) => [`${fmt(byHour[h])} posts`, `${hourRange(h)}, ${percent(byHour[h], t.truths)} of posts`],
      row: (d) => [`${fmt(byDay[d])} posts`, `${DAYS[d]}, ${percent(byDay[d], t.truths)} of posts`],
    });

    el("monthly-sub").textContent = t.monthly.some((m) => m.partial) ? "Faded months are incomplete." : "";
    columns("monthly", t.monthly.map((m) => ({
      label: monthName(m.month), value: m.count, faded: m.partial, tip: [`${fmt(m.count)} posts`, monthName(m.month) + (m.partial ? ", incomplete" : "")],
    })), endLabels("monthly", t.monthly.length));

    setParam("posts", which === "all" ? "all" : null);
  }
  check("posts", new URLSearchParams(location.search).get("posts") ?? "own");
  onChange("posts", render);
  render();
}

function showLengths({ length }: Stats, { engagement }: Insights) {
  el("length-title").textContent = `Half of his posts are under ${fmt(length.median)} characters; the longest has ${fmt(length.max)}`;
  const most = Math.max(...length.bins.map((b) => b.count));
  el("lengths").replaceChildren(...length.bins.map((b, i) => {
    const bar = make("i");
    bar.style.width = `${(75 * b.count) / most}%`;
    return make("tr", {}, make("td", {}, rangeName(b)), make("td", {}, bar, percent(b.count, length.truths, 0)),
      make("td", {}, times(engagement.likes.length[i].ratio)), make("td", {}, times(engagement.reposts.length[i].ratio)));
  }));
}

function showEngagement(insights: Insights, words: Words) {
  const display = new Map(words.words.map((w) => [w.word, w.display]));
  function render() {
    const which = checked("reaction") as "likes" | "reposts";
    const e = insights.engagement[which];
    const name = (w: { word: string }) => display.get(w.word) ?? w.word;
    const top = e.most[0], bottom = e.least[e.least.length - 1];
    el("reaction-words-title").textContent = `Posts with “${name(top)}” get the most ${which}, posts with “${name(bottom)}” the fewest`;
    el("reaction-words-sub").textContent = `${times(top.ratio)} means a typical post with “${name(top)}” got ${fmt(100 * (top.ratio - 1))}% more ${which} than his typical post that month. `
      + `Shown are the 10 highest and 10 lowest of ${fmt(e.words)} words found in 40 or more posts. Small differences mean little.`;
    ratioBars("reaction-words", [...e.most, ...e.least].map((w) => ({
      label: name(w), value: w.ratio, tip: [`${times(w.ratio)} the ${which} of a typical post`, `Median of ${fmt(w.truths)} posts`],
    })), times);
  }
  onChange("reaction", render);
  render();
}

try {
  const posts = loadPosts();
  posts.catch(() => {});
  const [words, stats, insights] = await Promise.all([load<Words>("words"), load<Stats>("stats"), load<Insights>("insights")]);
  showSource(insights);
  showWords(words, insights, posts);
  showTiming(stats);
  showLengths(stats, insights);
  showEngagement(insights, words);
} catch (e) {
  console.error(e);
  el("error").textContent = "The data could not be loaded. The site has to be opened through a web server, not as a local file.";
  el("error").hidden = false;
}
