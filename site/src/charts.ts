import * as echarts from "echarts/core";
import { BarChart, HeatmapChart, LineChart, ScatterChart } from "echarts/charts";
import { AriaComponent, GridComponent, MarkLineComponent, TooltipComponent, VisualMapComponent } from "echarts/components";
import { LabelLayout } from "echarts/features";
import { SVGRenderer } from "echarts/renderers";
import type { EChartsCoreOption } from "echarts/core";

echarts.use([BarChart, HeatmapChart, LineChart, ScatterChart, AriaComponent, GridComponent, MarkLineComponent, TooltipComponent, VisualMapComponent, LabelLayout, SVGRenderer]);

export const fmt = (n: number, digits = 0) =>
  n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function el(id: string): HTMLElement {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Missing #${id}`);
  return e;
}

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function theme() {
  return {
    page: css("--page"), surface: css("--surface"), ink: css("--ink"), ink2: css("--ink-2"), grid: css("--grid"), axis: css("--axis"),
    selected: css("--selected"),
    series: css("--series").split(",").map((c) => c.trim()),
    heat: css("--heat").split(",").map((c) => c.trim()),
  };
}
type Theme = ReturnType<typeof theme>;

const charts = new Map<string, { chart: echarts.ECharts; build: (t: Theme) => EChartsCoreOption }>();

function draw(id: string, build: (t: Theme) => EChartsCoreOption): echarts.ECharts {
  let entry = charts.get(id);
  if (!entry) {
    const chart = echarts.init(el(id), null, { renderer: "svg" });
    new ResizeObserver(() => chart.resize()).observe(el(id));
    entry = { chart, build };
    charts.set(id, entry);
  }
  entry.build = build;
  entry.chart.setOption(base(theme(), build), { notMerge: true });
  return entry.chart;
}

function base(t: Theme, build: (t: Theme) => EChartsCoreOption): EChartsCoreOption {
  return {
    aria: { enabled: true },
    animationDuration: 250,
    animationDurationUpdate: 250,
    textStyle: { fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif", color: t.ink },
    ...build(t),
  };
}

type Tip = [value: string, label: string];

matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  for (const { chart, build } of charts.values()) chart.setOption(base(theme(), build), { notMerge: true });
});

const tooltip = (t: Theme, content: (index: number) => Tip[], trigger: "item" | "axis" = "item") => ({
  trigger,
  axisPointer: { type: "line", lineStyle: { color: t.axis, type: "solid" } },
  backgroundColor: t.surface,
  borderColor: t.axis,
  textStyle: { color: t.ink, fontSize: 13 },
  confine: true,
  formatter: (p: { dataIndex: number } | { dataIndex: number }[]) => {
    const div = document.createElement("div");
    for (const [value, label] of content((Array.isArray(p) ? p[0] : p).dataIndex)) {
      const strong = document.createElement("strong");
      strong.textContent = value;
      const small = document.createElement("div");
      small.textContent = label;
      small.style.color = t.ink2;
      div.append(strong, small);
    }
    return div;
  },
});

const categoryAxis = (t: Theme, data: string[], extra: object = {}) => ({
  type: "category", data, axisTick: { show: false }, axisLine: { lineStyle: { color: t.axis } },
  axisLabel: { color: t.ink2, fontSize: 12, ...extra },
});

const valueAxis = (t: Theme) => ({
  type: "value", splitNumber: 4, splitLine: { lineStyle: { color: t.grid } },
  axisLabel: { color: t.ink2, fontSize: 12, formatter: (n: number) => fmt(n, Number.isInteger(n) ? 0 : 1) },
});

/** Evenly spaced labels that always include the first and the last. */
function endLabels(id: string, count: number) {
  return {
    showMinLabel: true, showMaxLabel: true, alignMinLabel: "left", alignMaxLabel: "right",
    interval: (i: number) => {
      const slot = Math.max(el(id).clientWidth - 60, 1) / count;
      const step = [1, 2, 3, 4, 6, 12].find((s) => s * slot >= 70) ?? count;
      const last = count - 1;
      return i === 0 || i === last || (i % step === 0 && Math.min(i, last - i) * slot >= 95);
    },
  };
}

export interface Series { name: string; color: number; values: number[] }

export function lines(id: string, labels: string[], series: Series[], tip: (index: number) => Tip[]) {
  const several = series.length > 1;
  draw(id, (t) => ({
    grid: { left: 4, right: several ? 96 : 16, top: 12, bottom: 4, containLabel: true },
    tooltip: tooltip(t, tip, "axis"),
    xAxis: { ...categoryAxis(t, labels, endLabels(id, labels.length)), boundaryGap: false },
    yAxis: valueAxis(t),
    series: series.map((s) => ({
      type: "line", name: s.name, data: s.values, symbol: "circle", symbolSize: 8, showSymbol: false,
      color: t.series[s.color], lineStyle: { width: 2, cap: "round", join: "round" },
      areaStyle: several ? undefined : { opacity: 0.12 }, itemStyle: { borderColor: t.page, borderWidth: 2 },
      endLabel: {
        show: several, formatter: `{dot|●} ${s.name.length > 12 ? `${s.name.slice(0, 11)}…` : s.name}`, color: t.ink2, fontSize: 12,
        rich: { dot: { color: t.series[s.color], fontSize: 12 } },
      },
      labelLayout: { moveOverlap: "shiftY" },
    })),
  }));
}

interface HeatTips { cell: (x: number, y: number) => Tip; column: (x: number) => Tip; row: (y: number) => Tip }

/** Heatmap with the column totals above it and the row totals to its right. */
export function heatmap(id: string, xs: string[], ys: string[], grid: number[][], tips: HeatTips, { left = 40, unit = "posts", most }: { left?: number; unit?: string; most?: number } = {}) {
  const cells = grid.flatMap((row, y) => row.map((v, x) => [x, y, v]));
  const max = most ?? Math.max(...cells.map((c) => c[2]));
  const byColumn = xs.map((_, x) => grid.reduce((n, row) => n + row[x], 0));
  const byRow = grid.map((row) => row.reduce((n, v) => n + v, 0));
  const narrow = el(id).clientWidth < 700;
  const right = narrow ? 76 : 150, top = 76, bottom = 68;
  draw(id, (t) => {
    const total = (values: number[], position: string, show: boolean, tip: (i: number) => Tip) => ({
      type: "bar", data: values, barCategoryGap: "20%", itemStyle: { color: t.axis }, emphasis: { itemStyle: { color: t.ink2 } },
      label: { show, position, color: t.ink2, fontSize: 12, formatter: (p: { dataIndex: number }) => fmt(values[p.dataIndex]) },
      tooltip: { formatter: tooltip(t, (i) => [tip(i)]).formatter },
    });
    return {
      grid: [{ left, right, top, bottom }, { left, right, top: 20, height: top - 24 }, { right: 40, width: right - 44, top, bottom }],
      tooltip: tooltip(t, (i) => [tips.cell(cells[i][0], cells[i][1])]),
      xAxis: [
        { ...categoryAxis(t, xs, { interval: narrow ? 5 : 2 }), axisLine: { show: false } },
        { type: "category", data: xs, gridIndex: 1, show: false },
        { type: "value", gridIndex: 2, show: false, max: Math.max(...byRow) },
      ],
      yAxis: [
        { ...categoryAxis(t, ys), inverse: true, axisLine: { show: false } },
        { type: "value", gridIndex: 1, show: false, max: Math.max(...byColumn) },
        { type: "category", data: ys, gridIndex: 2, show: false, inverse: true },
      ],
      visualMap: {
        min: 0, max, seriesIndex: 0, orient: "horizontal", left: 0, bottom: 0, itemWidth: 12, itemHeight: 140,
        text: [`${fmt(max)}${most ? " or more" : ""} ${unit}`, "0"], textStyle: { color: t.ink2, fontSize: 12 }, inRange: { color: t.heat },
      },
      series: [
        { type: "heatmap", data: cells, itemStyle: { borderColor: t.page, borderWidth: 1 }, emphasis: { itemStyle: { borderColor: t.ink } } },
        { ...total(byColumn, "top", !narrow, tips.column), xAxisIndex: 1, yAxisIndex: 1 },
        { ...total(byRow, "right", true, tips.row), xAxisIndex: 2, yAxisIndex: 2 },
      ],
    };
  });
}

/** A line stretched to the width of its box, with a dot at the peak. */
export function sparkline(values: number[], peak: number): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const point = (i: number) => `${(100 * i) / Math.max(values.length - 1, 1)} ${18 - (16 * values[i]) / (values[peak] || 1)}`;
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 100 20");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  // A zero-length line with round caps stays a circle in a stretched SVG.
  for (const [name, d] of [["line", `M${values.map((_, i) => point(i)).join("L")}`], ["dot", `M${point(peak)}h0`]]) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("class", name);
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

export type Poll = [day: string, approve: number, disapprove: number, pollster: string];

/** A post in a chart. `label` is a quote from it to write next to the chart, on line `row`. */
export interface Mark { day: string; url: string; head: string; quote?: string; label?: string; row?: number; text: () => Promise<string> }
/** `figure` is the approval he names in the post. */
export interface Claim extends Mark { figure?: number }

/** The part of a post around the term, with the term marked. */
export function excerpt(text: string, term: string): HTMLElement {
  const pattern = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['’]/g, "['’]").replace(/["“”]/g, "[\"“”]").replace(/\s+/g, "\\s+");
  const m = !term ? null : new RegExp(`(?<![\\p{L}\\d])${pattern}(?![\\p{L}\\d])`, "iu").exec(text);
  const at = m?.index ?? 0;
  const end = at + (m?.[0].length ?? 0);
  const from = at < 200 ? 0 : text.lastIndexOf(" ", at - 140) + 1;
  const cut = text.indexOf(" ", Math.max(end, from + 340));
  const to = cut < 0 ? text.length : cut;
  return make("p", {}, from ? "… " : "", text.slice(from, at), m ? make("mark", {}, m[0]) : "", text.slice(end, to), to < text.length ? " …" : "");
}

/** Without a mouse, a tap shows the post, which then has the link. */
const touch = matchMedia("(hover: none)").matches;
const postTip = (marks: Mark[]) => ({
  formatter: (p: { dataIndex: number }) => {
    const { head, quote, text, url } = marks[p.dataIndex];
    const body = make("p", {}, "Loading…");
    text().then((s) => body.replaceWith(excerpt(s, quote ?? "")), () => { body.textContent = "The post could not be loaded."; });
    return make("div", { className: "post-tip" }, make("strong", {}, head), body, make("span", { className: "sub" }, touch ? make("a", { href: url, target: "_blank", rel: "noopener" }, "Open on Truth Social") : "Click to open on Truth Social"));
  },
});

/** Quotes that end in the last part of the chart are written to the left of their day. */
function quoteLabels(t: Theme, marks: Mark[], y: (m: Mark) => number, first: string, last: string, small: boolean, after: (m: Mark) => string = () => "") {
  const late = (m: Mark) => (Date.parse(m.day) - Date.parse(first)) / (Date.parse(last) - Date.parse(first)) > 0.8;
  return {
    type: "scatter", symbolSize: 1, z: 6, itemStyle: { color: "transparent", opacity: 1 }, tooltip: postTip(marks),
    data: marks.map((m) => ({
      value: [m.day, y(m)], url: m.url,
      label: { show: true, position: late(m) ? "left" : "right", distance: 4, color: t.series[0], fontSize: small ? 11 : 12,
        formatter: `${m.label}{after|${after(m)}}`, rich: { after: { color: t.ink, fontSize: small ? 11 : 12 } } },
    })),
  };
}

const openPost = (chart: echarts.ECharts) => chart.on("click", (p) => {
  const url = (p.data as { url?: string } | undefined)?.url;
  if (url && !touch) window.open(url, "_blank", "noopener");
});

const TIP_STYLE = "max-width: 340px; white-space: normal; overflow-wrap: anywhere;";
const timeAxis = (t: Theme, min: string, max: string, narrow: boolean) => ({
  type: "time", min, max, splitNumber: narrow ? 3 : 8, axisLine: { lineStyle: { color: t.axis } }, axisTick: { show: false }, splitLine: { show: false },
  axisLabel: { color: t.ink2, fontSize: 12, hideOverlap: true, formatter: { year: "{MMM} {yyyy}", month: "{MMM}" } },
});
const fewer = <T,>(id: string, marks: T[]) => (el(id).clientWidth < 1000 ? [marks[0], marks[marks.length - 1]] : marks);

/** What he says about his ratings, on the scale of the polls. */
export function pollChart(id: string, polls: Poll[], average: [day: string, approve: number, disapprove: number][], claims: Claim[]) {
  const date = (d: string) => new Date(d).toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const byDay = new Map(average.map((a) => [a[0], a[1]]));
  const first = average[0], last = average[average.length - 1];
  const real = (c: Mark) => byDay.get(c.day) ?? last[1];
  const marks = claims.map((c) => ({ ...c, head: `${c.head}. The average poll said ${fmt(real(c))}%.` }));
  const named = marks.filter((c) => c.figure);
  openPost(draw(id, (t) => {
    const narrow = el(id).clientWidth < 700;
    const quoted = fewer(id, marks.filter((c) => c.label));
    const depth = (c: Mark) => 27.5 - 3 * c.row!;
    const line = (c: Mark, to: number) => [{ coord: [c.day, real(c)] }, { coord: [c.day, to] }];
    return {
      useUTC: true,
      grid: { left: 36, right: narrow ? 62 : 104, top: 12, bottom: 24 },
      tooltip: { ...tooltip(t, (i) => [[`${fmt(polls[i][1])}% approve, ${fmt(polls[i][2])}% disapprove`, `${polls[i][3]}, ${date(polls[i][0])}`]]), enterable: touch, extraCssText: TIP_STYLE },
      xAxis: timeAxis(t, first[0], last[0], narrow),
      yAxis: { ...valueAxis(t), min: 20, max: 70, interval: 10, axisLabel: { color: t.ink2, fontSize: 12, formatter: "{value}%" } },
      series: [
        { type: "scatter", data: polls.map((p) => [p[0], p[1]]), symbolSize: 4, cursor: "default", itemStyle: { color: t.ink2, opacity: 0.25 } },
        { type: "line", data: average.map((a) => [a[0], a[1]]), showSymbol: false, silent: true, tooltip: { show: false }, color: t.ink, lineStyle: { width: 2 },
          endLabel: { show: true, color: t.ink, fontSize: 12, formatter: `${narrow ? "Polls" : "Average poll"} ${fmt(last[1])}%` },
          markLine: { silent: true, symbol: "none", label: { show: false }, lineStyle: { type: "solid", width: 1, color: t.series[0], opacity: 0.55 },
            data: [...named.map((c) => line(c, c.figure!)), ...quoted.map((c) => line(c, depth(c)))] } },
        quoteLabels(t, quoted, depth, first[0], last[0], narrow, (c) => ` at ${fmt(real(c))}%`),
        { type: "scatter", z: 5, tooltip: postTip(marks), itemStyle: { color: t.series[0], opacity: 1, borderColor: t.page, borderWidth: 1 },
          data: marks.map((c) => ({
            value: [c.day, c.figure ?? real(c)], url: c.url, symbolSize: c.figure ? 10 : 7,
            label: { show: Boolean(c.figure), position: "top", color: t.series[0], fontWeight: 600, fontSize: 12, formatter: `${c.figure}%` },
          })) },
      ],
    };
  }));
}

/** Visits to the golf club as bars from arrival to departure, with his posts from there. Quotes go above (`row` > 0) and below. */
export function golfChart(id: string, visits: [day: string, from: number, to: number][], posts: (Mark & { hour: number })[], first: string, last: string) {
  const [open, close] = [8, 19.2];
  const y = (m: Mark) => (m.row! > 0 ? open - 0.2 - 0.95 * m.row! : close + 0.2 - 0.95 * m.row!);
  const hour = (h: number) => (h === 12 ? "12 pm" : h < 12 ? `${h} am` : `${h - 12} pm`);
  openPost(draw(id, (t) => {
    const narrow = el(id).clientWidth < 700;
    const quoted = fewer(id, posts.filter((p) => p.label).sort((a, b) => a.day.localeCompare(b.day)));
    return {
      useUTC: true,
      grid: { left: 44, right: 12, top: 4, bottom: 24 },
      tooltip: { ...tooltip(t, () => []), enterable: touch, extraCssText: TIP_STYLE },
      xAxis: { ...timeAxis(t, first, last, narrow), position: "bottom", axisLine: { onZero: false, lineStyle: { color: t.axis } } },
      yAxis: { type: "value", inverse: true, min: open - 3.4, max: close + 2.6, show: false },
      series: [
        { type: "line", data: [], silent: true, markLine: { silent: true, symbol: "none", animation: false, label: { show: false }, data: [
          ...[9, 12, 15, 18].map((h) => ({ yAxis: h, lineStyle: { type: "solid", width: 1, color: t.grid }, label: { show: true, position: "start", color: t.ink2, fontSize: 12, formatter: hour(h) } })),
          ...visits.map(([d, from, to]) => [{ coord: [d, from], lineStyle: { type: "solid", width: narrow ? 1.5 : 3, color: t.series[2], opacity: 0.5 } }, { coord: [d, to] }]),
          ...quoted.map((p) => [{ coord: [p.day, p.hour], lineStyle: { type: "solid", width: 1, color: t.series[0], opacity: 0.55 } }, { coord: [p.day, y(p)] }]),
        ] } },
        quoteLabels(t, quoted, y, first, last, narrow),
        { type: "scatter", z: 5, symbolSize: narrow ? 5 : 7, tooltip: postTip(posts), itemStyle: { color: t.series[0], opacity: 1, borderColor: t.page, borderWidth: 1 },
          data: posts.map((p) => ({ value: [p.day, p.hour], url: p.url })) },
      ],
    };
  }));
}
