import { el, theme } from "./charts";

/** Positions go from 0 to 1, from the top left. */
export interface Dot { x: number; y: number }
export interface Tick { at: number; label: string; strong?: boolean }
export interface Group { color: number; dots: number[] }

interface Plot {
  /** null for posts that can't be placed */
  points: (Dot | null)[];
  xTicks: (narrow: boolean) => Tick[];
  yTicks: Tick[];
  tip: (index: number) => Node[];
  open: (index: number) => void;
}

const PAD = { left: 44, right: 8, top: 8, bottom: 24 };
const REACH = 14;

export function dotPlot(id: string, { points, xTicks, yTicks, tip, open }: Plot) {
  const box = el(id);
  const canvas = document.createElement("canvas");
  const tooltip = document.createElement("div");
  tooltip.className = "dot-tip";
  tooltip.hidden = true;
  box.replaceChildren(canvas, tooltip);

  let groups: Group[] = [];
  let hovered = -1;
  let touch = false;

  const x = (at: number) => PAD.left + at * (box.clientWidth - PAD.left - PAD.right);
  const y = (at: number) => PAD.top + at * (box.clientHeight - PAD.top - PAD.bottom);

  function draw() {
    const t = theme(), width = box.clientWidth, height = box.clientHeight, narrow = width < 600;
    canvas.width = width * devicePixelRatio;
    canvas.height = height * devicePixelRatio;
    const c = canvas.getContext("2d")!;
    c.scale(devicePixelRatio, devicePixelRatio);
    c.font = "12px system-ui, -apple-system, 'Segoe UI', sans-serif";
    c.lineWidth = 1;

    c.textAlign = "right";
    c.textBaseline = "middle";
    for (const { at: position, label, strong } of yTicks) {
      const at = Math.round(y(position)) + 0.5;
      c.strokeStyle = strong ? t.ink2 : t.grid;
      c.beginPath();
      c.moveTo(PAD.left, at);
      c.lineTo(width - PAD.right, at);
      c.stroke();
      c.fillStyle = t.ink2;
      c.fillText(label, PAD.left - 6, at);
    }
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    for (const { at: position, label } of xTicks(narrow)) {
      const at = Math.round(x(position)) + 0.5;
      c.strokeStyle = t.axis;
      c.beginPath();
      c.moveTo(at, height - PAD.bottom);
      c.lineTo(at, height - PAD.bottom + 5);
      c.stroke();
      if (at + c.measureText(label).width < width) c.fillText(label, at, height - 5);
    }

    const plot = (list: Iterable<number>, r: number) => {
      c.beginPath();
      for (const i of list) {
        const d = points[i];
        if (!d) continue;
        const px = x(d.x), py = y(d.y);
        c.moveTo(px + r, py);
        c.arc(px, py, r, 0, 2 * Math.PI);
      }
    };
    c.fillStyle = t.ink2;
    c.globalAlpha = 0.45;
    plot(points.keys(), narrow ? 1 : 1.5);
    c.fill();
    c.globalAlpha = 1;
    for (const g of groups) {
      c.fillStyle = t.series[g.color];
      plot(g.dots, narrow ? 1.8 : 2.6);
      c.fill();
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
      const at = Math.hypot(x(d.x) - px, y(d.y) - py) - (lit.has(i) ? 3 : 0);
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
    const px = x(points[i]!.x), py = y(points[i]!.y), w = tooltip.offsetWidth;
    const left = px + 12 + w <= box.clientWidth ? px + 12 : px - 12 - w;
    tooltip.style.left = `${Math.max(0, Math.min(left, box.clientWidth - w))}px`;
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
