import { el, excerpt, fmt, make } from "./charts";
import { loadText, type Post } from "./data";

export const SVG = "http://www.w3.org/2000/svg";
export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number>, ...children: (Node | string)[]) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, String(v));
  e.append(...children);
  return e;
}

export const link = (p: Post) => `https://truthsocial.com/@realDonaldTrump/${p.id}`;
export const outside = (href: string, text: string) => make("a", { href, target: "_blank", rel: "noopener" }, text);
export const when = (p: Post) => new Date(p.created_at).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "long", timeStyle: "short" });

/** A post for a tooltip: `note` goes under its date, and the excerpt starts around `term`. */
export function postTip(post: Post, { note, term = "" }: { note?: string; term?: string } = {}): Node[] {
  const text = make("p", {}, "Loading…");
  // The delay keeps a sweep over the chart from loading every month.
  setTimeout(() => {
    if (text.isConnected) loadText(post).then((s) => text.replaceWith(excerpt(s, term)), () => { text.textContent = "The post could not be loaded."; });
  }, 60);
  const likes = post.likes === null ? "" : `${fmt(post.likes)} likes. `;
  return [make("strong", {}, when(post)), ...(note ? [make("div", {}, note)] : []), text, make("span", { className: "sub" }, likes, outside(link(post), "Open on Truth Social"))];
}

export interface Hit { nodes: Node[]; url?: string }

/** Shows a tooltip for the elements with `data-tip` in a chart. With a mouse a click opens the link, with a finger the tooltip has it. */
export function tips(id: string, content: (tip: string) => Hit) {
  const box = el(id);
  const tip = make("div", { className: "dot-tip", hidden: true });
  let shown: Element | null = null;
  const show = (target: Element | null, touch: boolean) => {
    if (target === shown) return;
    shown = target;
    tip.hidden = !target;
    if (!target) return;
    if (!tip.isConnected) box.append(tip);
    tip.classList.toggle("touch", touch);
    tip.replaceChildren(...content((target as HTMLElement | SVGElement).dataset.tip!).nodes);
    const a = target.getBoundingClientRect(), b = box.getBoundingClientRect();
    tip.style.left = `${Math.max(0, Math.min(a.left + a.width / 2 - b.left + 12, b.width - tip.offsetWidth))}px`;
    tip.style.top = `${a.bottom - b.top + 6}px`;
  };
  const at = (e: Event) => (e.target as Element).closest?.("[data-tip]") ?? null;
  let touch = false;
  box.addEventListener("pointerdown", (e) => { touch = e.pointerType === "touch"; });
  box.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") show(at(e), false); });
  box.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch") show(null, false); });
  box.addEventListener("click", (e) => {
    if (tip.contains(e.target as Node)) return;
    const target = at(e);
    if (touch) show(target, true);
    else if (target) {
      const { url } = content((target as HTMLElement | SVGElement).dataset.tip!);
      if (url) window.open(url, "_blank", "noopener");
    }
  });
  document.addEventListener("pointerdown", (e) => { if (!box.contains(e.target as Node)) show(null, false); });
}

/** Draws again when the width changes. */
export function onWidth(id: string, draw: (width: number) => void) {
  let width = 0;
  new ResizeObserver(() => { const now = el(id).clientWidth; if (now && now !== width) draw(width = now); }).observe(el(id));
}
