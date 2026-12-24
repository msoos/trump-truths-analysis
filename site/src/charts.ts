import * as echarts from "echarts/core";
import { BarChart, HeatmapChart, LineChart } from "echarts/charts";
import { AriaComponent, GridComponent, MarkLineComponent, TooltipComponent, VisualMapComponent } from "echarts/components";
import { LabelLayout } from "echarts/features";
import { SVGRenderer } from "echarts/renderers";
import type { EChartsCoreOption } from "echarts/core";

echarts.use([BarChart, HeatmapChart, LineChart, AriaComponent, GridComponent, MarkLineComponent, TooltipComponent, VisualMapComponent, LabelLayout, SVGRenderer]);

export const fmt = (n: number, digits = 0) =>
  n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function el(id: string): HTMLElement {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Missing #${id}`);
  return e;
}

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function theme() {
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

const referenceLine = (t: Theme, at: object, text: string, position: string) => ({
  silent: true, symbol: "none", animation: false, data: [at], lineStyle: { color: t.ink2, type: "solid", width: 1 },
  label: { formatter: text, color: t.ink2, fontSize: 12, position },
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
export function endLabels(id: string, count: number) {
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

export interface Point { label: string; value: number; tip: Tip; faded?: boolean }

export function columns(id: string, points: Point[], axisLabel: object = {}, opts: { color?: number; gap?: string } = {}) {
  const { color = 0, gap } = opts;
  draw(id, (t) => ({
    grid: { left: 4, right: 8, top: 12, bottom: 4, containLabel: true },
    tooltip: tooltip(t, (i) => [points[i].tip]),
    xAxis: categoryAxis(t, points.map((p) => p.label), axisLabel),
    yAxis: valueAxis(t),
    series: [{
      type: "bar", data: points.map((p) => ({ value: p.value, itemStyle: { opacity: p.faded ? 0.35 : 1 } })), barMaxWidth: gap ? undefined : 24, barCategoryGap: gap ?? "20%",
      itemStyle: { color: t.series[color], borderRadius: [4, 4, 0, 0] }, emphasis: { itemStyle: { color: "inherit", borderColor: t.ink, borderWidth: 1.5 } },
    }],
  }));
}

export function rankedBars(id: string, points: Point[], opts: { selected?: number; onSelect?: (index: number) => void; } = {}) {
  const { selected, onSelect } = opts;
  el(id).style.height = `${points.length * 24 + 16}px`;
  const chart = draw(id, (t) => ({
    grid: { left: 4, right: 56, top: 4, bottom: 4, containLabel: true },
    tooltip: tooltip(t, (i) => [points[i].tip]),
    xAxis: { type: "value", show: false },
    yAxis: { ...categoryAxis(t, [], { color: t.ink2, fontSize: 13, interval: 0, width: 190, overflow: "truncate" }), data: points.map((p, i) => (i === selected ? { value: p.label, textStyle: { color: t.ink, fontWeight: "bold" } } : p.label)), inverse: true },
    series: [{
      type: "bar", barMaxWidth: 18, barCategoryGap: "20%", cursor: onSelect ? "pointer" : "default",
      data: points.map((p, i) => ({ value: p.value, itemStyle: { color: i === selected ? t.selected : t.series[0] } })),
      itemStyle: { borderRadius: [0, 4, 4, 0] }, emphasis: { itemStyle: { color: "inherit", borderColor: t.ink, borderWidth: 1.5 } },
      label: { show: true, position: "right", color: t.ink2, opacity: 1, fontSize: 12, formatter: (p: { dataIndex: number }) => fmt(points[p.dataIndex].value) },
    }],
  }));
  if (!onSelect) return;
  const zr = chart.getZr();
  zr.off("click");
  zr.on("click", (e) => {
    const i = chart.convertFromPixel({ yAxisIndex: 0 }, e.offsetY) as unknown as number;
    if (i >= 0 && i < points.length) onSelect(i);
  });
  zr.off("mousemove");
  zr.on("mousemove", () => zr.setCursorStyle("pointer"));
}

/** Bars from a 1× line, on a log scale so that 2× and 0.5× are equally long. */
export function ratioBars(id: string, points: Point[], format: (n: number) => string) {
  el(id).style.height = `${points.length * 24 + 40}px`;
  const reach = Math.max(...points.map((p) => Math.abs(Math.log2(p.value)))) * (el(id).clientWidth < 500 ? 1.6 : 1.25);
  draw(id, (t) => ({
    grid: { left: 4, right: 8, top: 28, bottom: 4, containLabel: true },
    tooltip: tooltip(t, (i) => [points[i].tip]),
    xAxis: { type: "value", show: false, min: -reach, max: reach },
    yAxis: { ...categoryAxis(t, points.map((p) => p.label), { fontSize: 13, interval: 0 }), axisLine: { show: false }, inverse: true },
    series: [{
      type: "bar", barMaxWidth: 18, barCategoryGap: "20%", itemStyle: { color: t.series[0] },
      emphasis: { itemStyle: { color: "inherit", borderColor: t.ink, borderWidth: 1.5 } },
      data: points.map((p) => ({
        value: Math.log2(p.value), label: { position: p.value < 1 ? "left" : "right" },
        itemStyle: { borderRadius: p.value < 1 ? [4, 0, 0, 4] : [0, 4, 4, 0] },
      })),
      label: { show: true, color: t.ink2, fontSize: 12, formatter: (p: { dataIndex: number }) => format(points[p.dataIndex].value) },
      markLine: referenceLine(t, { xAxis: 0 }, "1× typical post", "start"),
    }],
  }));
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
export function heatmap(id: string, xs: string[], ys: string[], grid: number[][], tips: HeatTips) {
  const cells = grid.flatMap((row, y) => row.map((v, x) => [x, y, v]));
  const max = Math.max(...cells.map((c) => c[2]));
  const byColumn = xs.map((_, x) => grid.reduce((n, row) => n + row[x], 0));
  const byRow = grid.map((row) => row.reduce((n, v) => n + v, 0));
  const narrow = el(id).clientWidth < 700;
  const left = 40, right = narrow ? 76 : 150, top = 76, bottom = 68;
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
        text: [`${fmt(max)} posts`, "0"], textStyle: { color: t.ink2, fontSize: 12 }, inRange: { color: t.heat },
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
