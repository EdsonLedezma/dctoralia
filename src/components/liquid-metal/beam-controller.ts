/**
 * Decides which card outlines move. Only visible cards animate, and only a few
 * at once; every other card keeps the same static outline. The light is moved
 * with transforms, so the compositor does the work and nothing repaints.
 */
const SPEED = 240; // px per second along the outline
const lights = new Map<Element, Animation | null>();
const visible = new Set<Element>();
let intersection: IntersectionObserver | undefined;
let resize: ResizeObserver | undefined;
let reduced: MediaQueryList | undefined;

/** Clockwise lap; each corner is reached at its share of the perimeter. */
export function beamKeyframes(width: number, height: number) {
  const corner = width / (width + height) / 2;
  return [
    { offset: 0, transform: "translate(0px, 0px)" },
    { offset: corner, transform: `translate(${width}px, 0px)` },
    { offset: 0.5, transform: `translate(${width}px, ${height}px)` },
    { offset: 0.5 + corner, transform: `translate(0px, ${height}px)` },
    { offset: 1, transform: "translate(0px, 0px)" },
  ];
}

export function beamsAllowed({
  coarse,
  reduce,
}: {
  coarse: boolean;
  reduce: boolean;
}) {
  if (reduce) return 0;
  return coarse ? 3 : 6;
}

function stop(ring: Element) {
  lights.get(ring)?.cancel();
  if (lights.has(ring)) lights.set(ring, null);
  ring.removeAttribute("data-live");
  resize?.unobserve(ring);
}

function run(ring: Element) {
  const light = ring.firstElementChild;
  const { offsetWidth: width, offsetHeight: height } = ring as HTMLElement;
  if (!light || !width || !height || typeof light.animate !== "function")
    return;
  const previous = lights.get(ring);
  const progress = previous?.effect?.getComputedTiming().progress ?? 0;
  previous?.cancel();
  const duration = Math.max(5, (2 * (width + height)) / SPEED) * 1000;
  const animation = light.animate(beamKeyframes(width, height), {
    duration,
    iterations: Infinity,
  });
  animation.currentTime = progress * duration;
  lights.set(ring, animation);
  ring.setAttribute("data-live", "");
}

function refresh() {
  const limit = beamsAllowed({
    coarse: window.matchMedia("(pointer: coarse)").matches,
    reduce: Boolean(reduced?.matches),
  });
  // Cards already moving keep their turn, so the light does not hop around.
  const chosen = new Set(
    [...visible]
      .sort((a, b) => Number(!lights.get(a)) - Number(!lights.get(b)))
      .slice(0, limit),
  );
  for (const [ring, animation] of lights) {
    if (!chosen.has(ring)) {
      if (animation) stop(ring);
    } else if (!animation) {
      run(ring);
      resize?.observe(ring);
    }
  }
}

function setup() {
  if (intersection) return;
  reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  reduced.addEventListener("change", refresh);
  const sizes = new WeakMap<Element, string>();
  resize = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const { offsetWidth, offsetHeight } = target as HTMLElement;
      const size = `${offsetWidth}x${offsetHeight}`;
      if (sizes.get(target) !== size && lights.get(target)) run(target);
      sizes.set(target, size);
    }
  });
  intersection = new IntersectionObserver((entries) => {
    for (const entry of entries)
      if (entry.isIntersecting) visible.add(entry.target);
      else visible.delete(entry.target);
    refresh();
  });
}

export function registerBeam(ring: Element) {
  if (typeof IntersectionObserver === "undefined") return () => undefined;
  setup();
  lights.set(ring, null);
  intersection?.observe(ring);
  return () => {
    intersection?.unobserve(ring);
    stop(ring);
    visible.delete(ring);
    lights.delete(ring);
    refresh();
  };
}
