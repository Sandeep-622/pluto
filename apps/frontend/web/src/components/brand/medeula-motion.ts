const holdDuration = 1100;
const transitionDuration = 1900;
const cycle = 2 * (holdDuration + transitionDuration);
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const ease = (value: number) => {
  const t = clamp(value);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const layout = [
  { x: 111.5, y: 61, w: 115, h: 126, toX: 248, toY: -8, order: 1 },
  { x: 54, y: 146.5, w: 58, h: 69, toX: 112, toY: 70.5, order: 0 },
  { x: 432.5, y: 145.5, w: 77, h: 87, toX: 384, toY: 227.5, order: 3 },
  { x: 366.5, y: 61, w: 113, h: 126, toX: 384, toY: 70.5, order: 2 },
  { x: 111.5, y: 233, w: 115, h: 128, toX: 112, toY: 227.5, order: 5 },
  { x: 366.5, y: 233, w: 113, h: 128, toX: 248, toY: 306, order: 4 },
  { x: 239.5, y: 143, w: 115, h: 126, toX: 248, toY: 149, order: 2 }
].map((item) => ({
  ...item,
  radius: Math.hypot(item.x - 248, item.y - 149),
  targetRadius: Math.hypot(item.toX - 248, item.toY - 149),
  angle: Math.atan2(item.y - 149, item.x - 248),
  targetAngle: Math.atan2(item.toY - 149, item.toX - 248)
}));

/** Animate this loading SVG instance; return a complete React/Strict Mode cleanup. */
export function animateMedeulaLogo(svg: SVGSVGElement, prefix: string): () => void {
  const symbol = svg.querySelector<SVGGElement>("[data-symbol]")!;
  const defs = svg.querySelector<SVGDefsElement>("defs")!;
  const hexagons = [...svg.querySelectorAll<SVGGElement>("[data-hexagon]")];
  const originalChildren = [...symbol.childNodes];
  const generatedDefs: SVGElement[] = [];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frame: number | undefined;
  let elapsed = 0;
  let lastTime: number | undefined;
  let disposed = false;

  function element<K extends keyof SVGElementTagNameMap>(
    tag: K, attributes: Record<string, string | number>, parent: SVGElement
  ): SVGElementTagNameMap[K] {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    parent.appendChild(node);
    if (parent === defs) generatedDefs.push(node);
    return node;
  }

  const movers = hexagons.map((hexagon, index) => {
    const wrapper = element("g", { "data-node": index + 1 }, symbol);
    wrapper.appendChild(hexagon);
    return wrapper;
  });
  const highlights = hexagons.map((hexagon, index) => {
    const id = `${prefix}-hold-sheen-${index}`;
    const gradient = element("linearGradient", { id, x1: 0, y1: 1, x2: 1, y2: 0 }, defs);
    for (const [offset, opacity] of [[0, 0], [.38, 0], [.50, .7], [.62, 0], [1, 0]]) {
      element("stop", { offset, "stop-color": "#568dff", "stop-opacity": opacity }, gradient);
    }
    const overlay = hexagon.querySelector<SVGPathElement>('[aria-label="Navy inset"] path')!.cloneNode(false) as SVGPathElement;
    overlay.setAttribute("fill", `url(#${id})`);
    overlay.setAttribute("stroke", "none");
    overlay.setAttribute("opacity", "0");
    hexagon.appendChild(overlay);
    return { gradient, overlay };
  });
  symbol.querySelectorAll('[aria-label="Reflective connector"]').forEach((node) => node.remove());
  const linkLayer = element("g", { "data-connections": "" }, symbol);
  symbol.prepend(linkLayer);
  const edges = new Map<string, { from: number; to: number; m: boolean; network: boolean }>();
  function connect(pairs: number[][], shape: "m" | "network") {
    for (const [from, to] of pairs) {
      const key = [from, to].sort((a, b) => a - b).join("-");
      if (!edges.has(key)) edges.set(key, { from, to, m: false, network: false });
      edges.get(key)![shape] = true;
    }
  }
  connect([[0, 4], [0, 6], [3, 5], [3, 6]], "m");
  connect([
    [0, 3], [3, 2], [2, 5], [5, 4], [4, 1], [1, 0],
    [6, 0], [6, 3], [6, 2], [6, 5], [6, 4], [6, 1]
  ], "network");
  const links = [...edges.values()].map((edge, index) => {
    const id = `${prefix}-moving-link-${index}`;
    const gradient = element("linearGradient", { id, gradientUnits: "userSpaceOnUse" }, defs);
    const stops: [number, string][] = [
      [0, "#111925"], [.24, "#687991"], [.38, "#111b30"],
      [.65, "#020408"], [.84, "#143b8f"], [1, "#03070e"]
    ];
    for (const [offset, color] of stops) element("stop", { offset, "stop-color": color }, gradient);
    const group = element("g", {}, linkLayer);
    const strokes: [string, number][] = [["#030609", 10.5], [`url(#${id})`, 6.5], ["#2357b8", .8]];
    const lines = strokes.map(([stroke, width]) => element("line", {
      stroke, "stroke-width": width, "stroke-linecap": "round"
    }, group));
    return { ...edge, gradient, group, lines };
  });

  function render(time: number, moving = false) {
    let progress = 0;
    let transition: number | null = null;
    let direction = 1;
    let holdProgress: number | null = moving ? time / holdDuration : 0;
    if (moving && time >= holdDuration && time < holdDuration + transitionDuration) {
      transition = (time - holdDuration) / transitionDuration;
      progress = ease(transition);
      holdProgress = null;
    } else if (moving && time >= holdDuration + transitionDuration && time < 2 * holdDuration + transitionDuration) {
      progress = 1;
      holdProgress = (time - holdDuration - transitionDuration) / holdDuration;
    } else if (moving && time >= 2 * holdDuration + transitionDuration) {
      transition = (time - 2 * holdDuration - transitionDuration) / transitionDuration;
      progress = 1 - ease(transition);
      direction = -1;
      holdProgress = null;
    }
    const orbitProgress = transition === null ? 0 : ease((transition - .14) / .70);
    const orbit = orbitProgress > 0 && orbitProgress < 1 ? Math.PI * 2 * orbitProgress : 0;
    const breathing = moving && holdProgress !== null
      ? 1 + .012 * Math.sin(Math.PI * clamp(holdProgress)) ** 2 : 1;
    symbol.setAttribute("transform", `translate(248 149) scale(${breathing}) translate(-248 -149)`);
    const positions = layout.map((item, index) => {
      const departure = .14 + item.order * .015;
      const local = transition === null ? null : ease((transition - departure) / (.84 - departure));
      const t = local === null ? progress : direction === 1 ? local : 1 - local;
      const arc = t === 0 || t === 1 ? 0 : Math.sin(Math.PI * t);
      let x = lerp(item.x, item.toX, t);
      let y = lerp(item.y, item.toY, t);
      if (arc > 0 && index !== 6) {
        const radius = lerp(item.radius, item.targetRadius, t) + 38 * arc;
        const angle = lerp(item.angle, item.targetAngle, t) + .21 * arc;
        x = 248 + radius * Math.cos(angle);
        y = 149 + radius * Math.sin(angle);
      } else if (arc > 0) {
        x += 18 * arc * Math.cos(t * Math.PI * 2);
        y += 18 * arc * Math.sin(t * Math.PI * 2);
      }
      // Rotate positions, not artwork: the hexagons remain upright.
      if (orbit !== 0) {
        const dx = x - 248, dy = y - 149;
        x = 248 + dx * Math.cos(orbit) - dy * Math.sin(orbit);
        y = 149 + dx * Math.sin(orbit) + dy * Math.cos(orbit);
      }
      const depth = 1 - .10 * arc;
      movers[index].setAttribute("transform",
        `translate(${x} ${y}) scale(${lerp(1, 98 / item.w, t) * depth} ${lerp(1, 108 / item.h, t) * depth}) translate(${-item.x} ${-item.y})`);
      const sweep = holdProgress === null ? 0
        : clamp((holdProgress - ((x - 54) / 379) * .23 - ((y + 8) / 314) * .06) / .70);
      highlights[index].overlay.setAttribute("opacity",
        String(moving && holdProgress !== null ? .34 * Math.sin(Math.PI * sweep) : 0));
      highlights[index].gradient.setAttribute("gradientTransform", `translate(${lerp(-.65, .65, sweep)} 0)`);
      return { x, y };
    });
    for (const { from, to, m, network, gradient, group, lines } of links) {
      const a = positions[from], b = positions[to];
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const nx = -(b.y - a.y) / length * 3.25, ny = (b.x - a.x) / length * 3.25;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      let extension = progress === 1 ? Number(network) : Number(m);
      if (transition !== null) {
        extension = Number(direction === 1 ? m : network) * (1 - ease(transition / .14))
          + Number(direction === 1 ? network : m) * ease((transition - .84) / .16);
      }
      for (const line of lines) {
        for (const [key, value] of Object.entries({ x1: a.x, y1: a.y, x2: lerp(a.x, b.x, extension), y2: lerp(a.y, b.y, extension) })) {
          line.setAttribute(key, String(value));
        }
      }
      for (const [key, value] of Object.entries({ x1: mx + nx, y1: my + ny, x2: mx - nx, y2: my - ny })) {
        gradient.setAttribute(key, String(value));
      }
      group.setAttribute("opacity", extension > .001 ? "1" : "0");
    }
  }

  const canAnimate = () => !disposed && !document.hidden && !reducedMotion.matches;
  function tick(now: number) {
    if (!canAnimate()) { frame = undefined; return; }
    if (lastTime !== undefined) elapsed += Math.min(now - lastTime, 64);
    lastTime = now;
    render(elapsed % cycle, true);
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    lastTime = undefined;
    if (reducedMotion.matches) { elapsed = 0; render(0); }
    if (canAnimate()) frame = requestAnimationFrame(tick);
  }
  document.addEventListener("visibilitychange", sync);
  reducedMotion.addEventListener("change", sync);
  render(0);
  sync();
  return () => {
    disposed = true;
    if (frame !== undefined) cancelAnimationFrame(frame);
    document.removeEventListener("visibilitychange", sync);
    reducedMotion.removeEventListener("change", sync);
    highlights.forEach(({ overlay }) => overlay.remove());
    generatedDefs.forEach((node) => node.remove());
    symbol.replaceChildren(...originalChildren);
    symbol.removeAttribute("transform");
  };
}
