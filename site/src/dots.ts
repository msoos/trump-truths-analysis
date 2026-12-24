import { el, theme } from "./charts";

/** `day` counts from `start`, a UTC midnight standing for a Washington date. `minute` is the time of day. */
export interface Dot { day: number; minute: number }
export interface Group { color: number; dots: number[] }

const DAY = 86_400_000;
const PAD = { left: 44, right: 8, top: 8, bottom: 24 };
const REACH = 14;

export function dotPlot(id: string, dots: Dot[], start: number, tip: (index: number) => Node[], open: (index: number) => void) {
  const box = el(id);
  const canvas = document.createElement("canvas");
  const tooltip = document.createElement("div");
  tooltip.className = "dot-tip";
  tooltip.hidden = true;
  box.replaceChildren(canvas, tooltip);

  const days = Math.max(...dots.map((d) => d.day)) + 1;
  let groups: Group[] = [];
  let hovered = -1;
  let touch = false;

  const x = (day: number) => PAD.left + ((day + 0.5) / days) * (box.clientWidth - PAD.left - PAD.right);
  const y = (minute: number) => PAD.top + (minute / 1440) * (box.clientHeight - PAD.top - PAD.bottom);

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
    for (const [hour, label] of [[0, "12 am"], [6, "6 am"], [12, "12 pm"], [18, "6 pm"], [24, "12 am"]] as const) {
      const at = Math.round(y(hour * 60)) + 0.5;
      c.strokeStyle = t.grid;
      c.beginPath();
      c.moveTo(PAD.left, at);
      c.lineTo(width - PAD.right, at);
      c.stroke();
      c.fillStyle = t.ink2;
      c.fillText(label, PAD.left - 6, at);
    }
    c.textAlign = "left";
    c.textBaseline = "alphabetic";
    const first = new Date(start);
    for (let m = 0; ; m += narrow ? 6 : 3) {
      const date = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + m, 1));
      const day = (date.getTime() - start) / DAY;
      if (day >= days) break;
      const at = Math.round(x(day - 0.5)) + 0.5;
      c.strokeStyle = t.axis;
      c.beginPath();
      c.moveTo(at, height - PAD.bottom);
      c.lineTo(at, height - PAD.bottom + 5);
      c.stroke();
      const label = date.toLocaleDateString("en-US", { month: "short", year: m === 0 || date.getUTCMonth() === 0 ? "numeric" : undefined, timeZone: "UTC" });
      if (at + c.measureText(label).width < width) c.fillText(label, at, height - 5);
    }

    const plot = (list: Iterable<number>, r: number) => {
      c.beginPath();
      for (const i of list) {
        const px = x(dots[i].day), py = y(dots[i].minute);
        c.moveTo(px + r, py);
        c.arc(px, py, r, 0, 2 * Math.PI);
      }
    };
    c.fillStyle = t.ink2;
    c.globalAlpha = 0.45;
    plot(dots.keys(), narrow ? 1 : 1.5);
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
    dots.forEach((d, i) => {
      const at = Math.hypot(x(d.day) - px, y(d.minute) - py) - (lit.has(i) ? 3 : 0);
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
    const px = x(dots[i].day), py = y(dots[i].minute), w = tooltip.offsetWidth;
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
