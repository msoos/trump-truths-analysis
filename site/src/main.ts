import { columns, el, endLabels, fmt, heatmap, lines, rankedBars, ratioBars } from "./charts";
import { load, type Insights, type Post, type Stats, type Term, type Timing, type Words } from "./data";

const TOP = 10;
const INTERESTING = ["iran", "biden", "tariffs", "russia", "china", "crime", "dumocrats", "ukraine", "israel", "obama", "venezuela", "putin", "epstein", "elon", "zelenskyy"];
const MAX_COMPARED = 4;
// The site opens on the first one.
const COMBOS = [["iran", "tariffs"], ["putin", "zelenskyy", "ukraine"], ["democrats", "dumocrats"], ["tariffs", "china", "canada"]];
const SPARSE_HOUR = 4000;
const RARE = 100;
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const HOURS = Array.from({ length: 24 }, (_, h) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`);

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const argMax = (a: number[]) => a.indexOf(Math.max(...a));
const percent = (n: number, total: number, digits = 1) => `${fmt((100 * n) / total, digits)}%`;
const times = (n: number) => `${fmt(n, 2)}×`;
const hourRange = (h: number) => `${HOURS[h]} to ${HOURS[(h + 1) % 24]}`;
const blockName = (h: number, hours: number) => ((h + hours) % 12 ? `${h % 12 || 12}–${HOURS[h + hours]}` : `${HOURS[h]}–12`);
const monthName = (m: string, month: "short" | "long" = "short") =>
  new Date(`${m}-15T00:00:00Z`).toLocaleDateString("en-US", { month, year: "numeric", timeZone: "UTC" });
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

/** Names every hour within 5% of the busiest, as ties are common. */
function busiestHoursTitle(grid: number[][]): string {
  const max = Math.max(...grid.flat());
  const peaks = grid.flatMap((row, d) => row.flatMap((n, h) => (n >= 0.95 * max ? [`${DAYS[d]} ${HOURS[h]}`] : [])));
  return peaks.length === 1 ? `His busiest hour of the week is ${peaks[0]}`
    : `His busiest hours of the week: ${peaks.slice(0, -1).join(", ")} and ${peaks[peaks.length - 1]}`;
}

const peakHours = (byHour: number[]) => [argMax(byHour.slice(0, 12)), 12 + argMax(byHour.slice(12))];
const hourTotals = (t: Timing) => HOURS.map((_, h) => sum(t.weekday_hour.map((d) => d[h])));
const rangeName = (b: { from: number; to: number | null }) =>
  b.to === null ? `${fmt(b.from)}+` : b.from === 1 ? `Under ${b.to + 1}` : `${fmt(b.from)}–${fmt(b.to)}`;

function showSummary(words: Words, stats: Stats, { source, capitals }: Insights) {
  const days = (Date.parse(words.source.to) - Date.parse(words.source.from)) / 86_400_000;
  const [am, pm] = peakHours(hourTotals(stats.timing.own));
  const facts = [
    [`${fmt(words.source.truths / days, 1)} a day`, `${fmt(words.source.truths)} original posts since the inauguration. With reposts and everything else, about ${fmt(stats.timing.all.truths / days)} a day`],
    [`${HOURS[am]} and ${HOURS[pm]}`, "his busiest hours, Washington time"],
    [`1 in ${fmt(1 / capitals.share)} words`, "is in ALL CAPS, not counting acronyms"],
    [`${fmt(stats.length.median)} characters`, `is his typical (median) post; the longest has ${fmt(stats.length.max)}`],
  ];
  el("tiles").replaceChildren(...facts.map(([value, label]) =>
    make("div", { className: "card" }, make("strong", {}, value), make("span", { className: "sub" }, label))));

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
  const showDots = el("dots") as HTMLInputElement;
  const months = data.months.map((m) => monthName(m));
  let loaded: Post[] | undefined;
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

  function chips() {
    el("chips").replaceChildren(...(compared.length < 2 ? [] : compared.map(({ term, color }, i) => {
      const dot = make("i");
      dot.style.background = getComputedStyle(document.documentElement).getPropertyValue("--series").split(",")[color];
      return make("span", { className: i === active ? "chip active" : "chip" },
        make("button", { type: "button", onclick: () => { active = i; update(); } }, dot, term.label),
        make("button", { type: "button", ariaLabel: `Remove ${term.label}`, onclick: () => {
          compared.splice(i, 1);
          active = Math.min(active > i ? active - 1 : active, compared.length - 1);
          update();
        } }, "×"));
    })));
  }

  /** The month of each example post, numbered as in the list. Posts of the same month share a dot. */
  function dots(term: Term, all: Post[]) {
    const byMonth = new Map<number, number[]>();
    term.examples.forEach((post, i) => {
      const month = new Date(all[post].created_at).toLocaleDateString("en-CA", { year: "numeric", month: "2-digit", timeZone: "America/New_York" });
      const index = data.months.indexOf(month);
      byMonth.set(index, [...(byMonth.get(index) ?? []), i + 1]);
    });
    return [...byMonth].map(([index, numbers]) => ({ index, text: numbers.join(",") }));
  }

  async function examples(term: Term) {
    el("examples-title").textContent = `His most liked posts with “${term.label}”`;
    const all = await posts.catch(() => null);
    if (compared[active].term !== term) return;
    if (!all) {
      el("examples").textContent = "The posts could not be loaded.";
      return;
    }
    el("examples").replaceChildren(...term.examples.map((i, n) => {
      const post = all[i];
      const likes = post.likes === null ? "" : `, ${fmt(post.likes)} likes`;
      return make("article", { className: "post" }, excerpt(post.text, term.label, showDots.checked ? n + 1 : undefined),
        make("span", { className: "sub" }, `${dayName(post.created_at)}${likes}. `,
          make("a", { href: `https://truthsocial.com/@realDonaldTrump/${post.id}`, target: "_blank", rel: "noopener" }, "Open on Truth Social")));
    }));
  }

  const rate = (t: Term, i: number) => (10000 * t.monthly[i]) / data.month_words[i];

  function detail() {
    const { term, color } = compared[active];
    el("trend-title").textContent = `${compared.map((c) => `“${c.term.label}”`).join(", ")} over time`;
    el("trend-sub").textContent = "Uses per 10,000 words he wrote that month."
      + (compared.length === 1 ? ` ${fmt(term.count)} uses in ${fmt(term.truths)} posts overall.` : "");
    el("dots-label").textContent = `Number his most liked posts with “${term.label}”, as in the list of posts`;
    const drawTrend = (all?: Post[]) => lines("trend", months, compared.map((c) => ({
      name: c.term.label, color: c.color, values: months.map((_, i) => rate(c.term, i)), dots: all && c.term === term ? dots(term, all) : [],
    })),
      (i) => compared.map(({ term: t }) =>
        [`${compared.length > 1 ? `${t.label}: ` : ""}${fmt(rate(t, i), 1)} per 10,000 words`, `${months[i]}, used ${fmt(t.monthly[i])} times`]));
    drawTrend(showDots.checked ? loaded : undefined);

    el("term-hours-title").textContent = `“${term.label}” by time of day`;
    const step = term.truths < RARE ? 4 : 1;
    el("term-hours-sub").textContent = "Uses per 10,000 words he wrote at that time, Washington time. "
      + (step > 1 ? `In 4-hour blocks, as only ${fmt(term.truths)} posts use it.` : "Faded hours have little text.");
    columns("term-hours", Array.from({ length: 24 / step }, (_, i) => {
      const h = i * step;
      const uses = sum(term.hourly.slice(h, h + step)), written = sum(data.hour_words.slice(h, h + step));
      const r = (10000 * uses) / written;
      return { label: step > 1 ? blockName(h, step) : HOURS[h], value: r, faded: written < SPARSE_HOUR,
        tip: [`${fmt(r, 1)} per 10,000 words`, `${HOURS[h]} to ${HOURS[(h + step) % 24]}, used ${fmt(uses)} times`] };
    }), step > 1 ? { interval: 0, hideOverlap: true } : { interval: 2 }, { color, gap: step > 1 ? "20%" : undefined });
    void examples(term);
  }

  function ranking() {
    const kind = checked("kind");
    const query = search.value.trim().toLowerCase().replaceAll("’", "'");
    const wantFiller = filler.checked || query !== "";
    const found = terms[kind].filter((t) => (wantFiller || !t.stop) && key(t).includes(query));
    const exact = found.findIndex((t) => key(t) === query);
    if (exact > 0) found.unshift(...found.splice(exact, 1));
    const top = found.slice(0, TOP);

    el("filler-label").hidden = kind === "phrases";
    el("ranking-title").textContent = query ? `${kind === "words" ? "Words" : "Phrases"} containing “${query}”` : `His top ${top.length} ${kind}`;
    el("ranking-sub").textContent = "Number of uses";
    el("ranking").hidden = top.length === 0;
    el("no-match").hidden = top.length > 0;
    el("no-match").textContent = kind === "words"
      ? "No match. Only words used at least 5 times are listed."
      : "No match. Only phrases used at least 20 times are listed.";
    if (!top.length) return;

    termBars("ranking", top);
  }

  function termBars(id: string, list: Term[], trends?: number[][]) {
    rankedBars(id, list.map((t) => ({
      label: t.label, value: t.count, tip: [`${fmt(t.count)} uses`, `“${t.label}”, in ${fmt(t.truths)} posts`],
    })), { trends, selected: list.indexOf(compared[active].term), onSelect: (i) => { select(list[i]); update(); } });
  }

  function update() {
    chips();
    detail();
    ranking();
    termBars("interesting", interesting, interesting.map((t) => months.map((_, i) => rate(t, i))));
    for (const { term, button } of monthButtons) button.classList.toggle("active", term === compared[active].term);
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
  showDots.addEventListener("change", detail);
  showMonths();
  update();
  posts.then((all) => { loaded = all; detail(); }, () => { showDots.parentElement!.hidden = true; });
}

/** The part of a post around the term, with the term marked. */
function excerpt(text: string, term: string, number?: number): HTMLElement {
  const pattern = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll("'", "['’]").replace(/\s+/g, "\\s+");
  const m = new RegExp(`(?<![\\p{L}\\d])${pattern}(?![\\p{L}\\d])`, "iu").exec(text);
  const at = m?.index ?? 0;
  const end = at + (m?.[0].length ?? 0);
  const from = at < 200 ? 0 : text.lastIndexOf(" ", at - 140) + 1;
  const cut = text.indexOf(" ", Math.max(end, from + 340));
  const to = cut < 0 ? text.length : cut;
  return make("p", {}, number ? make("b", {}, `${number}`) : "", from ? "… " : "", text.slice(from, at), m ? make("mark", {}, m[0]) : "", text.slice(end, to), to < text.length ? " …" : "");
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

    const [am, pm] = peakHours(byHour);
    el("hours-title").textContent = `He posts most around ${HOURS[am]} and ${HOURS[pm]}`;
    columns("hours", byHour.map((c, h) => ({ label: HOURS[h], value: c, tip: [`${fmt(c)} posts`, `${hourRange(h)}, ${percent(c, t.truths)} of posts`] })), { interval: 2 });

    el("weekdays-title").textContent = weekdayTitle(byDay);
    columns("weekdays", byDay.map((c, d) => ({ label: DAYS[d].slice(0, 3), value: c, tip: [`${fmt(c)} posts`, `${DAYS[d]}, ${percent(c, t.truths)} of posts`] })), { interval: 0 }, { gap: "35%" });

    el("heatmap-title").textContent = busiestHoursTitle(t.weekday_hour);
    heatmap("heatmap", HOURS, DAYS.map((d) => d.slice(0, 3)), t.weekday_hour,
      (h, d) => [`${fmt(t.weekday_hour[d][h])} posts`, `${DAYS[d]}, ${hourRange(h)}`]);

    el("monthly-title").textContent = `His busiest month was ${monthName(t.monthly[argMax(t.monthly.map((m) => m.count))].month, "long")}`;
    el("monthly-sub").textContent = "Posts per month." + (t.monthly.some((m) => m.partial) ? " Faded months are incomplete." : "");
    columns("monthly", t.monthly.map((m) => ({
      label: monthName(m.month), value: m.count, faded: m.partial, tip: [`${fmt(m.count)} posts`, monthName(m.month) + (m.partial ? ", incomplete" : "")],
    })), endLabels("monthly", t.monthly.length));

    setParam("posts", which === "all" ? "all" : null);
  }
  check("posts", new URLSearchParams(location.search).get("posts") ?? "own");
  onChange("posts", render);
  render();
}

function showLengths({ length }: Stats) {
  el("length-title").textContent = `Half of his posts are under ${fmt(length.median)} characters; the longest has ${fmt(length.max)}`;
  columns("lengths", length.bins.map((b) => ({
    label: rangeName(b), value: b.count, tip: [`${fmt(b.count)} posts`, `${rangeName(b)} characters, ${percent(b.count, length.truths)} of posts`],
  })), { interval: 0, hideOverlap: true }, { gap: "2%", format: (n) => percent(n, length.truths, 0) });
}

function showEngagement(insights: Insights, words: Words, stats: Stats) {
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

    const ratios = e.length.map((l) => l.ratio);
    const rising = Math.min(...ratios.slice(3)) > Math.max(...ratios.slice(0, 3));
    el("reaction-length-title").textContent = rising ? `Longer posts get more ${which}` : `${which === "likes" ? "Likes" : "Reposts"} by length of post`;
    columns("reaction-length", e.length.map((l, i) => ({
      label: rangeName(stats.length.bins[i]), value: l.ratio, tip: [`${times(l.ratio)} the ${which} of a typical post`, `Median of ${fmt(l.truths)} posts`],
    })), { interval: 0, hideOverlap: true }, { gap: "2%", format: times, reference: 1 });
  }
  onChange("reaction", render);
  render();
}

try {
  const posts = load<Post[]>("posts");
  posts.catch(() => {});
  const [words, stats, insights] = await Promise.all([load<Words>("words"), load<Stats>("stats"), load<Insights>("insights")]);
  showSummary(words, stats, insights);
  showWords(words, insights, posts);
  showTiming(stats);
  showLengths(stats);
  showEngagement(insights, words, stats);
} catch (e) {
  console.error(e);
  el("error").textContent = "The data could not be loaded. The site has to be opened through a web server, not as a local file.";
  el("error").hidden = false;
}
