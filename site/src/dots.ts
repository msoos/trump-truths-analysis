import { el, theme } from "./charts";

/** Positions go from 0 to 1, from the top left. `shift` moves a dot sideways, in pixels. */
export interface Dot { x: number; y: number; shift?: number }
export interface Tick { at: number; label: string }
export interface Group { color: number; dots: number[] }

interface Plot {
  /** null for posts that can't be placed */
  points: (Dot | null)[];
  xTicks: (narrow: boolean) => Tick[];
  yTicks: Tick[];
  /** Fills the box from edge to edge, with larger dots */
  strip?: boolean;
  /** Larger dots, for a chart with few of them */
  large?: boolean;
  /** Written next to a dot, if there is room */
  labels?: { dot: number; text: string }[];
  /** Written below the dots, starting under this one */
  note?: { under: number; text: string };
  xTitle?: string;
  yTitle?: string;
  /** Room for yTitle and the labels of yTicks */
  left?: number;
  /** yTicks are names: larger, and lined up on the left */
  names?: boolean;
  /** Written to the right of each of yTicks, if there is room */
  asides?: string[];
  tip: (index: number) => Node[];
  open: (index: number) => void;
}

export const DAY = 86_400_000;

export function monthTicks(start: number, days: number, step: number) {
  const first = new Date(start);
  const ticks = [];
  for (let m = 0; ; m += step) {
    const date = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + m, 1));
    const at = (date.getTime() - start) / DAY / days;
    if (at >= 1) return ticks;
    ticks.push({ at, label: date.toLocaleDateString("en-US", { month: "short", year: m === 0 || date.getUTCMonth() === 0 ? "numeric" : undefined, timeZone: "UTC" }) });
  }
}

const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";
const REACH = 14;

export function dotPlot(id: string, { points, xTicks, yTicks, strip, large, labels = [], note, xTitle, yTitle, left = 44, names, asides, tip, open }: Plot) {
  const top = strip ? 3 : 8, bottom = strip ? 19 : xTitle ? 44 : 24;
  const box = el(id);
  const canvas = document.createElement("canvas");
  const tooltip = document.createElement("div");
  tooltip.className = "dot-tip";
  tooltip.hidden = true;
  box.replaceChildren(canvas, tooltip);

  let groups: Group[] = [];
  let hovered = -1;
  let touch = false;

  const right = () => (asides && box.clientWidth >= 900 ? 290 : 8);
  const x = (at: number) => left + at * (box.clientWidth - left - right());
  const y = (at: number) => top + at * (box.clientHeight - top - bottom);

  const dotX = (d: Dot) => x(d.x) + (d.shift ?? 0);

  function draw() {
    const t = theme(), width = box.clientWidth, height = box.clientHeight, narrow = width < 600;
    canvas.width = width * devicePixelRatio;
    canvas.height = height * devicePixelRatio;
    const c = canvas.getContext("2d")!;
    c.scale(devicePixelRatio, devicePixelRatio);
    c.font = `12px ${FONT}`;
    c.lineWidth = 1;

    c.textAlign = names ? "left" : "right";
    if (names) c.font = `14px ${FONT}`;
    c.textBaseline = "middle";
    for (const { at: position, label } of yTicks) {
      const at = Math.round(y(position)) + 0.5;
      c.strokeStyle = t.grid;
      c.beginPath();
      c.moveTo(left, at);
      c.lineTo(width - right(), at);
      c.stroke();
      c.fillStyle = names ? t.ink : t.ink2;
      c.fillText(label, names ? 0 : left - 6, at);
    }
    c.font = `12px ${FONT}`;
    c.fillStyle = t.ink2;
    c.textAlign = "left";
    if (right() > 8) asides!.forEach((text, i) => c.fillText(text, width - right() + 14, y(yTicks[i].at)));
    c.textBaseline = "alphabetic";
    for (const { at: position, label } of xTicks(narrow)) {
      const at = Math.round(x(position)) + 0.5;
      c.strokeStyle = t.axis;
      c.beginPath();
      c.moveTo(at, height - bottom);
      c.lineTo(at, height - bottom + 5);
      c.stroke();
      if (at + c.measureText(label).width < width) c.fillText(label, at, height - bottom + 19);
    }

    c.fillStyle = t.ink;
    c.font = `600 13px ${FONT}`;
    if (yTitle) {
      c.save();
      c.translate(12, (top + height - bottom) / 2);
      c.rotate(-Math.PI / 2);
      c.textAlign = "center";
      c.fillText(yTitle, 0, 0);
      c.restore();
    }
    if (xTitle) {
      c.textAlign = "center";
      c.fillText(xTitle, (left + width - right()) / 2, height - 5);
    }

    if (note) {
      c.font = `12px ${FONT}`;
      c.fillStyle = t.ink2;
      c.textAlign = "left";
      c.fillText(note.text, dotX(points[note.under]!) - 2, height - 3);
    }

    const plot = (list: Iterable<number>, r: number) => {
      c.beginPath();
      for (const i of list) {
        const d = points[i];
        if (!d) continue;
        const px = dotX(d), py = y(d.y);
        c.moveTo(px + r, py);
        c.arc(px, py, r, 0, 2 * Math.PI);
      }
    };
    c.fillStyle = t.ink2;
    c.globalAlpha = 0.45;
    plot(points.keys(), strip ? 1.8 : large ? (narrow ? 1.6 : 2.3) : narrow ? 1 : 1.5);
    c.fill();
    c.globalAlpha = 1;
    for (const g of groups) {
      c.fillStyle = t.series[g.color];
      plot(g.dots, narrow ? 1.8 : 2.6);
      c.fill();
    }
    c.fillStyle = t.ink;
    plot(labels.map((l) => l.dot).filter((i) => !groups.some((g) => g.dots.includes(i))), narrow ? 1.8 : 2.6);
    c.fill();
    if (!narrow) {
      c.font = `12px ${FONT}`;
      c.textBaseline = "middle";
      const taken: { from: number; to: number; at: number }[] = [];
      for (const { dot, text } of labels) {
        const d = points[dot];
        if (!d) continue;
        const px = dotX(d), size = c.measureText(text).width;
        const free = (from: number, at: number) => from > left && from + size < width - right() && at > 6
          && !taken.some((t) => from < t.to + 6 && from + size + 6 > t.from && Math.abs(t.at - at) < 13)
          && !points.some((p, i) => p && i !== dot && dotX(p) > from - 4 && dotX(p) < from + size + 4 && Math.abs(y(p.y) - at) < 8);
        const spot = [0, -5, 5].flatMap((shift) => [px + 8, px - 8 - size].map((from) => ({ from, at: y(d.y) + shift }))).find((s) => free(s.from, s.at));
        if (!spot) continue;
        const { from, at } = spot;
        taken.push({ from, to: from + size, at });
        c.textAlign = "left";
        c.lineWidth = 3;
        c.strokeStyle = t.page;
        c.strokeText(text, from, at);
        c.fillStyle = t.ink;
        c.fillText(text, from, at);
      }
      c.lineWidth = 1;
      c.textBaseline = "alphabetic";
    }
    if (hovered >= 0) {
      c.strokeStyle = t.ink;
      c.lineWidth = 1.5;
      plot([hovered], 5);
      c.stroke();
    }
  }

  /** The nearest dot, with the highlighted ones easier to hit. */
  function nearest(px: number, py: number) {
    const lit = new Set(groups.flatMap((g) => g.dots));
    let best = -1, distance = REACH;
    points.forEach((d, i) => {
      if (!d) return;
      const at = Math.hypot(dotX(d) - px, y(d.y) - py) - (lit.has(i) ? 3 : 0);
      if (at < distance) [best, distance] = [i, at];
    });
    return best;
  }

  function hover(i: number) {
    if (i === hovered) return;
    hovered = i;
    canvas.style.cursor = i < 0 ? "default" : "pointer";
    tooltip.hidden = i < 0;
    draw();
    if (i < 0) return;
    tooltip.classList.toggle("touch", touch);
    tooltip.replaceChildren(...tip(i));
    const px = dotX(points[i]!), py = y(points[i]!.y), w = tooltip.offsetWidth;
    const tipLeft = px + 12 + w <= box.clientWidth ? px + 12 : px - 12 - w;
    tooltip.style.left = `${Math.max(0, Math.min(tipLeft, box.clientWidth - w))}px`;
    tooltip.style.top = `${py + 12}px`;
  }

  canvas.addEventListener("pointerdown", (e) => { touch = e.pointerType === "touch"; });
  canvas.addEventListener("pointermove", (e) => { if (e.pointerType === "touch") return; touch = false; hover(nearest(e.offsetX, e.offsetY)); });
  canvas.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch") hover(-1); });
  canvas.addEventListener("click", (e) => {
    if (touch) hover(nearest(e.offsetX, e.offsetY));
    else if (hovered >= 0) open(hovered);
  });
  document.addEventListener("pointerdown", (e) => { if (!box.contains(e.target as Node)) hover(-1); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", draw);
  new ResizeObserver(draw).observe(box);

  return (next: Group[]) => {
    groups = next;
    draw();
  };
}
