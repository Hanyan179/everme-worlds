import * as THREE from 'three';
import type { HomeJourney } from '@/lib/homeJourney';
import type { RoomFurniture } from './roomGeometry';
import { wrapSurfaceText } from './roomSurfaces';

const sans = 'system-ui, "PingFang SC", sans-serif';

function surface(rig: RoomFurniture, width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const texture = rig.own(new THREE.CanvasTexture(canvas));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { ctx: canvas.getContext('2d'), texture };
}

// Text belongs to the reading layer. The work surface itself shows
// one quiet, edge-to-edge coastal print with no second application UI.
function drawNotebook(c: CanvasRenderingContext2D, landscape: HTMLCanvasElement) {
  c.drawImage(landscape, 0, 0, c.canvas.width, c.canvas.height);
}

/** Draw the lock-screen landscape once. Only the clock and public record change afterwards. */
function islandWallpaper(w: number, h: number, printedSun = true) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  if (!c) return canvas;
  const horizon = 391;
  const sky = c.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#24344e');
  sky.addColorStop(0.47, '#536d88');
  sky.addColorStop(0.78, '#ad9b9c');
  sky.addColorStop(1, '#e7b589');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, horizon);
  const sunX = 287,
    sunY = 341;
  // The large display moves its own sun and reflection in the glass shader.
  if (printedSun) {
    const glow = c.createRadialGradient(sunX, sunY, 6, sunX, sunY, 78);
    glow.addColorStop(0, '#ffe9c2');
    glow.addColorStop(0.16, '#efd0a66b');
    glow.addColorStop(1, '#edc3a000');
    c.fillStyle = glow;
    c.fillRect(sunX - 80, sunY - 80, 160, 160);
    c.fillStyle = '#fff0ca';
    c.beginPath();
    c.arc(sunX, sunY, 11, 0, Math.PI * 2);
    c.fill();
  }

  const sea = c.createLinearGradient(0, horizon, 0, h);
  sea.addColorStop(0, '#93a8a9');
  sea.addColorStop(0.24, '#547e8a');
  sea.addColorStop(0.71, '#315966');
  sea.addColorStop(1, '#183544');
  c.fillStyle = sea;
  c.fillRect(0, horizon, w, h - horizon);
  let seed = 905;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const island = (y: number, peaks: number[], color: string) => {
    c.beginPath();
    c.moveTo(0, y);
    for (let x = 0; x <= w; x += 2) {
      const u = (x / w) * (peaks.length - 1),
        i = Math.floor(u);
      const f = u - i,
        smooth = f * f * (3 - 2 * f);
      const peak = peaks[i] + ((peaks[i + 1] ?? peaks[i]) - peaks[i]) * smooth;
      c.lineTo(x, y - peak * (0.96 + 0.035 * Math.sin(x * 0.21) + 0.027 * Math.sin(x * 0.7)));
    }
    c.lineTo(w, y);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  };
  island(horizon, [25, 21, 37, 9, 5, 0, 0, 3, 18, 14, 28, 7], '#7a858f');
  island(horizon + 5, [5, 11, 0, 0, 0, 0, 0, 3, 9, 28, 26, 53], '#445d6b');
  for (let i = 0; i < 530; i++) {
    const t = rand() ** 1.7,
      x = rand() * w,
      y = horizon + 6 + t * (h - horizon - 6);
    const shine = printedSun && Math.abs(x - sunX) < 5 + 58 * t;
    c.fillStyle = shine ? 'rgba(255,215,165,.47)' : 'rgba(183,216,219,.21)';
    c.fillRect(x, y, 1 + (1 + 14 * t) * rand(), 0.63 + 1.16 * t);
  }
  return canvas;
}

type RecordTitle = Pick<HomeJourney['entries'][number], 'year' | 'title'>;

function drawPhone(
  c: CanvasRenderingContext2D,
  wallpaper: HTMLCanvasElement,
  clock: string,
  calendar: string,
  label: string,
  record?: RecordTitle,
) {
  const w = c.canvas.width;
  c.drawImage(wallpaper, 0, 0);
  c.textAlign = 'center';
  c.fillStyle = '#fcf4e7';
  c.font = '500 28px ' + sans;
  c.fillText(calendar, w / 2, 94, w - 54);
  c.font = '500 107px ' + sans;
  c.fillText(clock, w / 2, 206, w - 48);
  c.textAlign = 'left';
  if (record) {
    c.fillStyle = 'rgba(17,39,48,.78)';
    c.beginPath();
    c.roundRect(18, 519, w - 36, 145, 22);
    c.fill();
    c.fillStyle = '#d6e7e4';
    c.font = '500 24px ' + sans;
    c.fillText(label, 38, 557, 194);
    c.textAlign = 'right';
    c.font = '22px ' + sans;
    c.fillText(record.year, w - 38, 556, 124);
    c.textAlign = 'left';
    c.fillStyle = '#f4f2e8';
    c.font = '600 32px ' + sans;
    wrapSurfaceText(c, record.title.slice(0, 160), w - 76)
      .slice(0, 2)
      .forEach((s, i) => c.fillText(s, 38, 605 + 37 * i, w - 76));
  }
  // The screen is awake but locked, with its physical camera and earpiece in the bezel above it.
  c.strokeStyle = '#e9ece6';
  c.lineWidth = 3;
  c.beginPath();
  c.arc(w / 2, 32, 6.5, Math.PI, Math.PI * 2);
  c.stroke();
  c.fillStyle = '#e9ece6';
  c.beginPath();
  c.roundRect(w / 2 - 10, 31, 20, 15, 4);
  c.fill();
  c.beginPath();
  c.roundRect(w / 2 - 43, 716, 86, 5, 3);
  c.fill();
}

export function createDeskScreens(rig: RoomFurniture) {
  const notebook = surface(rig, 976, 586),
    handset = surface(rig, 408, 736);
  const wallpaper = islandWallpaper(408, 736);
  if (notebook.ctx) drawNotebook(notebook.ctx, islandWallpaper(1120, 662, false));
  notebook.texture.needsUpdate = true;
  let lastView: HomeJourney | undefined,
    lastMinute = -1;
  let record: RecordTitle | undefined;
  let calendar: Intl.DateTimeFormat;
  function update(view: HomeJourney, wallTime = Date.now()) {
    const changed = view !== lastView;
    const minute = Math.floor(wallTime / 60_000);
    if (!changed && minute === lastMinute) return;
    if (changed) {
      record = view.entries.find((entry) => entry.title.trim());
      calendar = new Intl.DateTimeFormat(view.desk.locale, { month: 'short', day: 'numeric', weekday: 'short' });
    }
    const date = new Date(wallTime);
    const time = [date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
    if (handset.ctx) drawPhone(handset.ctx, wallpaper, time, calendar.format(date), view.desk.chronicleLabel, record);
    handset.texture.needsUpdate = true;
    lastView = view;
    lastMinute = minute;
  }
  return { notebook: notebook.texture, handset: handset.texture, update };
}
