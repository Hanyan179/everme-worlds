interface Pose {
  yaw: number;
  pitch: number;
}

const limitPitch = (pitch: number) => Math.max(-0.92, Math.min(0.92, pitch));
const limitSpeed = (speed: number) => Math.max(-5, Math.min(5, speed));
const friction = 6.5;

/** Angles in radians, momentum in radians per second. Pointer timestamps are in milliseconds. */
export function createEarthSpin(initial: Pose) {
  let { yaw, pitch } = initial;
  let velocityX = 0;
  let velocityY = 0;
  let heldAt: number | null = null;
  let destination: Pose | null = null;
  const stop = () => {
    velocityX = velocityY = 0;
    heldAt = null;
    destination = null;
  };
  return {
    get yaw() {
      return yaw;
    },
    get pitch() {
      return pitch;
    },
    grab(now: number) {
      stop();
      heldAt = now;
    },
    drag(dx: number, dy: number, now: number) {
      if (heldAt === null || (!dx && !dy)) return;
      const seconds = Math.max(0.004, (now - heldAt) / 1000);
      heldAt = now;
      yaw += dx;
      pitch = limitPitch(pitch + dy);
      const weight = 1 - Math.exp(-36 * seconds);
      velocityX += (limitSpeed(dx / seconds) - velocityX) * weight;
      velocityY += (limitSpeed(dy / seconds) - velocityY) * weight;
    },
    release(now?: number) {
      if (heldAt === null) return;
      // Holding the globe still before lifting the finger brakes the throw.
      const fade = now === undefined || now - heldAt > 90 ? 0 : Math.exp(-Math.max(0, now - heldAt) * 0.025);
      velocityX *= fade;
      velocityY *= fade;
      heldAt = null;
    },
    focus(target: Pose) {
      stop();
      destination = target;
    },
    step(dt: number, inSky: boolean, idle: boolean, reduced: boolean) {
      if (inSky) {
        stop();
        if (!reduced) {
          yaw += dt * 0.055;
          pitch += (initial.pitch - pitch) * (1 - Math.exp(-1.4 * dt));
        }
        return;
      }
      if (heldAt !== null) return;
      if (destination) {
        const angle = destination.yaw - yaw;
        const dx = Math.atan2(Math.sin(angle), Math.cos(angle));
        const dy = destination.pitch - pitch;
        const done = reduced || Math.max(Math.abs(dx), Math.abs(dy)) < 0.002;
        const step = done ? 1 : 1 - Math.exp(-4.8 * dt);
        yaw += dx * step;
        pitch += dy * step;
        if (done) destination = null;
        return;
      }
      if (reduced) {
        stop();
        return;
      }
      // Integrate exponential deceleration, so the same throw goes just as far at 60 and 120 Hz.
      const damp = Math.exp(-friction * dt);
      const distance = (1 - damp) / friction;
      yaw += velocityX * distance;
      pitch = limitPitch(pitch + velocityY * distance);
      velocityX *= damp;
      velocityY *= damp;
      if (idle && Math.abs(velocityX) < 0.012) yaw += dt * 0.018;
    },
  };
}
