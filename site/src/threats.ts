import { el } from "./charts";

export interface Row {
  label: string;
  result: string;
  /** Positions on the time axis, from 0 to 1 */
  said: number[];
  due?: number;
  end?: number;
  outcome: "as said" | "partly" | "no" | "open";
  /** `full` after a click, with the posts */
  tip: (full: boolean) => Node[];
}

const TOP = 6, BOTTOM = 24, LEFT = 44, RIGHT = 8, FADE = 34;

function svg(tag: string, attributes: Record<string, string | number>, ...children: (Node | string)[]) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, String(v));
  e.append(...children);
  return e;
}

export function threatPlot(id: string, rows: Row[], xTicks: (narrow: boolean) => { at: number; label: string }[]) {
  const box = el(id);
  let STEP = 0;
  const tooltip = document.createElement("div");
  tooltip.className = "dot-tip threat-tip";
  tooltip.hidden = true;
  let shown = -1;
  let pinned = false;

  function draw() {
    const width = box.clientWidth, narrow = width < 600;
    STEP = narrow ? 35 : 20;
    const height = TOP + rows.length * STEP + BOTTOM;
    box.style.height = `${height}px`;
    const x = (at: number) => LEFT + at * (width - LEFT - RIGHT);
    const chart = svg("svg", { width, height });
    chart.append(svg("defs", {}, svg("linearGradient", { id: "fade", gradientUnits: "objectBoundingBox" },
      svg("stop", { offset: 0, class: "from" }), svg("stop", { offset: 1, class: "to" }))));
    for (const { at, label } of xTicks(narrow)) {
      const px = Math.round(x(at)) + 0.5;
      chart.append(svg("line", { class: "month", x1: px, x2: px, y1: 0, y2: height - BOTTOM }));
      if (px + 60 < width) chart.append(svg("text", { class: "tick", x: px, y: height - 6 }, label));
    }
    rows.forEach((r, i) => {
      const top = TOP + i * STEP, y = top + 10;
      const g = svg("g", { class: `threat ${r.outcome.replace(" ", "-")}`, tabindex: 0, role: "button", "aria-label": `${r.label}: ${r.result}` });
      g.append(svg("rect", { class: "hit", x: 0, y: top, width, height: STEP }));
      const from = x(r.said[0]);
      const due = r.due === undefined ? from : Math.min(x(r.due), width - 1);
      const to = r.end !== undefined ? x(r.end) : r.outcome === "open" ? due : from + FADE;
      // A rect, as a gradient does not work on a line without height.
      if (r.outcome === "no") g.append(svg("rect", { x: from, y: y - 1, width: to - from, height: 2, fill: "url(#fade)" }));
      else g.append(svg("line", { class: "span", x1: from, x2: to, y1: y, y2: y }));
      for (const s of r.said) g.append(svg("circle", { class: "said", cx: x(s), cy: y, r: r.outcome === "open" ? 3.5 : 2.5 }));
      if (r.end !== undefined) g.append(svg("circle", { class: "end", cx: to, cy: y, r: 4 }));
      const label = svg("text", { y: y + 4 }, svg("tspan", { class: "what" }, r.label), svg("tspan", narrow ? { class: "result", dy: 15 } : { class: "result", dx: 7 }, r.result)) as SVGTextElement;
      g.append(label);
      chart.append(g);
      g.addEventListener("pointerenter", (e) => { if ((e as PointerEvent).pointerType !== "touch" && !pinned) show(i, y); });
      g.addEventListener("click", () => { const again = pinned && shown === i; pinned = !again; show(again ? -1 : i, y); });
      g.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter") { pinned = true; show(i, y); } });
    });
    box.replaceChildren(chart, tooltip);
    chart.querySelectorAll<SVGTextElement>(".threat text").forEach((label, i) => {
      const marks = [...label.parentElement!.querySelectorAll<SVGGraphicsElement>("circle, line, rect:not(.hit)")].map((m) => m.getBBox());
      const right = Math.max(...marks.map((m) => m.x + m.width)) + 7;
      const [what, result] = [...label.children].map((t) => (t as SVGTSpanElement).getComputedTextLength());
      const fits = right + (narrow ? Math.max(what, result) : what + 7 + result) <= width;
      const at = String(fits ? right : x(rows[i].said[0]) - 8);
      label.setAttribute("x", at);
      if (narrow) label.children[1].setAttribute("x", at);
      if (!fits) label.setAttribute("text-anchor", "end");
    });
  }

  function show(i: number, y: number) {
    shown = i;
    if (i < 0) pinned = false;
    box.querySelectorAll(".threat").forEach((g, k) => g.classList.toggle("on", k === i));
    tooltip.hidden = i < 0;
    if (i < 0) return;
    tooltip.classList.toggle("touch", pinned);
    tooltip.scrollTop = 0;
    tooltip.replaceChildren(...rows[i].tip(pinned));
    const at = LEFT + rows[i].said[0] * (box.clientWidth - LEFT - RIGHT);
    tooltip.style.left = `${Math.max(0, Math.min(at, box.clientWidth - tooltip.offsetWidth))}px`;
    tooltip.style.top = `${y - 8 + STEP}px`;
  }

  box.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch" && !pinned) show(-1, 0); });
  document.addEventListener("pointerdown", (e) => { if (!box.contains(e.target as Node)) show(-1, 0); });
  let width = 0;
  new ResizeObserver(() => { if (box.clientWidth !== width) { width = box.clientWidth; draw(); show(-1, 0); } }).observe(box);
}
