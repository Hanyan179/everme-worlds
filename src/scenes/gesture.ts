// SPDX-License-Identifier: AGPL-3.0-only
// The trigger moves with its 3D subject. Capture the original hit even if the
// subject drifts out from under a fingertip. Only a tap should open a record.
export function bindSceneDrag(
  host: HTMLElement,
  source: (hit: Element) => HTMLElement | null,
  slide: (pixels: number) => void,
  tap?: (event: PointerEvent, hit: HTMLElement) => void,
  turn?: (pixels: number) => boolean,
) {
  let current: { node: HTMLElement; id: number; x: number; y: number } | undefined;
  let dragging = false;
  let lateral = false;
  let surfaceTap = false;
  const down = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
    dragging = false;
    lateral = false;
    surfaceTap = false;
    const node = source(event.target);
    if (!node) return;
    current = { node, id: event.pointerId, x: event.clientX, y: event.clientY };
    node.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    if (current?.id !== event.pointerId) return;
    const dy = current.y - event.clientY;
    if (!dragging && Math.hypot(current.x - event.clientX, dy) < 5) return;
    const dx = event.clientX - current.x;
    if (!dragging) lateral = !!turn && Math.abs(dx) > Math.abs(dy) * 1.14;
    dragging = true;
    if (lateral && turn && !turn(dx)) lateral = false;
    if (!lateral && dy) slide(dy);
    current.x = event.clientX;
    current.y = event.clientY;
  };
  const end = (event: PointerEvent) => {
    if (current?.id !== event.pointerId) return;
    if (event.type === 'pointerup' && !dragging) {
      // A tap on the moving mesh may open a dialog before the browser
      // dispatches the synthetic click. Don't also select the row now
      // underneath the finger. Actual control taps keep their click.
      surfaceTap = event.pointerType === 'touch' && !current.node.closest('button,a,input,select,textarea');
      tap?.(event, current.node);
    }
    current = undefined;
  };
  const click = (event: MouseEvent) => {
    if ((dragging || surfaceTap) && event.detail > 0) {
      surfaceTap = false;
      event.preventDefault();
      event.stopPropagation();
    }
  };
  host.addEventListener('pointerdown', down);
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerup', end);
  host.addEventListener('lostpointercapture', end);
  host.addEventListener('pointercancel', end);
  host.addEventListener('click', click, true);
  return () => {
    host.removeEventListener('pointerdown', down);
    host.removeEventListener('pointermove', move);
    host.removeEventListener('pointerup', end);
    host.removeEventListener('lostpointercapture', end);
    host.removeEventListener('pointercancel', end);
    host.removeEventListener('click', click, true);
    if (current?.node.hasPointerCapture(current.id)) current.node.releasePointerCapture(current.id);
  };
}

// Per-scene travel is shared by the site and the standalone studio.
// Give the shoal, whale, twilight and glowing bells separate stretches of water.
export const lookTravel = {
  'look-daybreak': 1.16,
  'look-sea-rail': 2.06,
  'look-ink-flight': 1.58,
  'look-crosswind': 2.85,
  'look-forest': 2.71,
  'look-stars': 2.162,
  'look-night-drift': 6.38,
};

// The return is one reversible stroke. Use its first stretch to swim
// through the reef before either the hull or the waterline starts to move.
export const reefPassEnd = 0.32;
export function ascentAt(stroke: number) {
  return Math.max(0, (stroke - reefPassEnd) / (1 - reefPassEnd));
}

// The slider is distance, not depth. Swim along the sunlit shelf first,
// then smoothly increase the descent rate beyond its lip. Integrate a
// smoothstep in the bend so a reversed stroke retraces the very same path.
export function seaDepthAt(distance: number) {
  const start = 0.23;
  const end = 0.45;
  const middle = (start + end) * 0.5;
  const shelfSlope = 0.25;
  const u = (distance - start) / (end - start);
  const bend = u <= 0 ? 0 : u >= 1 ? distance - middle : (end - start) * u ** 3 * (1 - 0.5 * u);
  return shelfSlope * distance + ((1 - shelfSlope) * bend) / (1 - middle);
}

export function studioDistance(id: string) {
  return Object.hasOwn(lookTravel, id) ? lookTravel[id as keyof typeof lookTravel] : 1;
}
export function approachSpeed(id: string) {
  if (id === 'look-forest' || id === 'look-stars') return 0.226;
  if (id === 'look-night-drift') return 0.049;
  if (id === 'tidal-inlet') return 0.095;
  if (id === 'look-crosswind') return 0.147;
  // Fast swipes still have to pass the close subjects. A direct seek
  // with the range control bypasses this rate, just as it does at sea.
  if (id === 'alpine-peaks') return 0.159;
  if (id === 'cascade-falls') return 0.127;
  if (id === 'prairie-aurora') return 0.107;
  if (id === 'mirror-bay') return 0.117;
  if (id === 'look-daybreak') return 0.424;
  return 0.795;
}
