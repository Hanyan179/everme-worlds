// SPDX-License-Identifier: AGPL-3.0-only
import { seaDepthAt } from '@/scenes/gesture';
import { strokeAngle, strokePower } from '@/scenes/daybreak/wing';
import { oarTurns, returnStrokePhase } from './voyage';
import type { EvermeSceneId } from './evermeWorld';

// Only coordinates reach the speaker. The renderer also receives private
// material in the owner edition, so don't pass a scene, record or URL here.
type Listen = (
  from: EvermeSceneId,
  to: EvermeSceneId,
  phase: number,
  at: number,
  walk: number,
  shore: number,
  room: number,
  clock: number,
) => void;
export let listenToJourney: Listen | undefined;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ramp = (x: number) => {
  const f = clamp(x);
  return f * f * (3 - 2 * f);
};

export function openSoundStage(inDocument = false) {
  let reading = inDocument;
  const context = new AudioContext();
  const level = context.createGain();
  level.gain.value = 0;
  const cut = context.createBiquadFilter();
  cut.type = 'highpass';
  cut.frequency.value = 43;
  cut.Q.value = 0.58;
  level.connect(cut).connect(context.destination);
  const layers = context.createGain();
  layers.connect(level);
  const length = 8 * context.sampleRate;
  const source = context.createBuffer(2, length, context.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = source.getChannelData(ch);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  }
  function filtered(hz: number, width: number, type: BiquadFilterType = 'bandpass') {
    const noise = context.createBufferSource();
    noise.buffer = source;
    noise.loop = true;
    const tone = context.createBiquadFilter();
    tone.type = type;
    tone.frequency.value = hz;
    tone.Q.value = width;
    const gain = context.createGain();
    gain.gain.value = 0;
    noise.connect(tone).connect(gain).connect(layers);
    noise.start(0, Math.random() * source.duration);
    return (time: number, value: number, freq = hz) => {
      gain.gain.setTargetAtTime(value, time, 0.227);
      tone.frequency.setTargetAtTime(freq, time, 0.338);
    };
  }
  const breeze = filtered(314, 0.71, 'lowpass');
  const air = filtered(754, 2.8);
  const wash = filtered(831, 0.938);
  const foam = filtered(3503, 1.66);
  const current = filtered(183, 0.583, 'lowpass');
  const still = filtered(147, 3.46);
  const rail = filtered(238, 1.83);
  const rustle = filtered(1821, 2.21);
  const swish = filtered(463, 1.31);

  // Short strokes of noise and resonances, with a finite release. Keep
  // their clocks on the audio timeline even when a display frame is long.
  function accent(
    kind: 'breath' | 'tone',
    when: number,
    from: number,
    to: number,
    volume: number,
    duration: number,
    pan = 0,
  ) {
    const peak = when + Math.min(0.093, duration * 0.094);
    const end = when + duration;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(volume, peak);
    gain.gain.exponentialRampToValueAtTime(0.00001, end);
    const speaker = context.createStereoPanner();
    speaker.pan.value = pan;
    gain.connect(speaker).connect(level);
    if (kind === 'tone') {
      const osc = context.createOscillator();
      osc.frequency.setValueAtTime(from, when);
      osc.frequency.exponentialRampToValueAtTime(to, end);
      osc.connect(gain);
      osc.start(when);
      osc.stop(end + 0.01);
    } else {
      const reed = context.createBufferSource();
      reed.buffer = source;
      const band = context.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.setValueAtTime(from, when);
      band.frequency.exponentialRampToValueAtTime(to, end);
      band.Q.value = 1.21;
      reed.connect(band).connect(gain);
      reed.start(when, Math.random() * 5);
      reed.stop(end + 0.01);
    }
  }
  function page() {
    if (context.state !== 'running') return;
    const now = context.currentTime;
    accent('breath', now, 3730, 824, 0.112, 0.467, -0.21);
    accent('breath', now + 0.081, 1806, 3521, 0.056, 0.281, 0.23);
    accent('breath', now + 0.273, 479, 252, 0.156, 0.143);
  }
  let lastFall: number | undefined,
    resonanceAt = -10;
  let nextRail = 0,
    nextDrop = 0,
    nextChirp = 0,
    nextWhale = 0;
  let stroke = -1,
    lastDip = -4;
  let last = -1,
    wasAbove = true,
    prevRoom = 0,
    lastPanel = -1,
    lastLeaf = 0,
    wingAt = -1;
  const listen: Listen = (from, to, phase, at, walk, shore, room, clock) => {
    const time = context.currentTime;
    if (time - last < 0.074 || context.state !== 'running') return;
    const elapsed = time - last;
    last = time;
    const dive = from === 'tidal-inlet' && to === 'look-night-drift';
    const surface = from === 'look-night-drift' && to === 'tidal-inlet';
    const sailingHome = from === 'look-night-drift' && to === 'hearth-ridge';
    const below = dive ? phase : surface ? 1 - phase : to === 'look-night-drift' ? 1 : 0;
    const wet = ramp((below - 0.542) / 0.239);
    const toCoast = from === 'look-daybreak' && to === 'mirror-bay';
    const leaving = from === 'mirror-bay' && to === 'look-daybreak';
    const surf = ramp(((leaving ? 1 - phase : phase) - 0.18) / 0.637);
    const mix = sailingHome
      ? ramp((phase - 0.357) / 0.181)
      : dive
        ? wet
        : surface
          ? 1 - wet
          : toCoast
            ? surf
            : leaving
              ? 1 - surf
              : ramp(phase);
    const share = (id: EvermeSceneId) => (from === id ? 1 - mix : 0) + (to === id ? mix : 0);
    const where = (id: EvermeSceneId) => (to === id ? walk : at);
    const salon = share('hearth-ridge');
    // Keep the room audible through the turntable close-up. Only an
    // actual playing track ducks this bed, even with an empty sleeve.
    const roomTone = salon + 0.68 * share('look-side-b');
    const outside = clamp(0.099 + 0.881 * ramp(shore * 2.86) + 0.84 * ramp((room - 0.637) * 4.62));
    const sea = salon * outside + share('mirror-bay') + share('tidal-inlet') + 0.386 * share('look-sea-rail');
    const grass = share('prairie-aurora') + 0.77 * share('look-forest');
    const snow = share('alpine-peaks');
    const skyWind = share('look-daybreak');
    const valley = share('cascade-falls');
    const seaDepth = share('look-night-drift');
    const railCar = share('look-sea-rail');
    const sketch = share('look-crosswind');
    const paper = share('look-ink-flight') + sketch;
    const dark = share('archive-orbit');
    const leavingShadow = from === 'archive-orbit' && to === 'hearth-ridge';
    const returningFromSky = to === 'archive-orbit' && from === 'hearth-ridge';
    const reach = leavingShadow ? phase : returningFromSky ? 1 - phase : 0;
    const plunge = where('archive-orbit');
    const spiral = dark * ramp((plunge - 0.231) / 0.217) * (1 - ramp((plunge - 0.718) / 0.273));
    const threshold = Math.exp(-(((plunge - 0.426) / 0.09) ** 2)) * dark;
    const fall = plunge + reach;
    const rush =
      lastFall === undefined || elapsed > 0.32
        ? 0
        : dark * ramp((fall - 0.32) / 0.41) * clamp(Math.abs(fall - lastFall) / (elapsed * (fall > 1 ? 0.29 : 0.127)));
    // Let the disc move past each ear, then leave a pocket of stillness.
    // When held between the two lights, do not replay the same sound.
    if (dark > 0.003 && lastFall !== undefined && time - resonanceAt > 1.451) {
      const direction = Math.sign(fall - lastFall);
      if (lastFall < 0.438 !== fall < 0.438) {
        accent('breath', time, direction > 0 ? 771 : 117, direction > 0 ? 87 : 625, 0.117, 2.33, -0.42 * direction);
        accent('tone', time + 0.136, 113, 56, 0.021, 3.57, 0.36 * direction);
        resonanceAt = time;
      } else if (lastFall < 1.269 !== fall < 1.269) {
        accent('tone', time, 263, 273, 0.008, 2.87, -0.56 * direction);
        accent('tone', time + 0.426, 543, 537, 0.004, 3.12, 0.52 * direction);
        resonanceAt = time;
      }
    }
    lastFall = dark > 0.003 ? fall : undefined;
    const ether =
      share('orbital-cosmos') +
      share('atlas-orbit') +
      share('earth-orbit') +
      share('workshop-orbit') +
      share('saturn-orbit') +
      share('look-stars');
    const swell = 0.5 + 0.34 * Math.sin(time * 1.13 + 0.77) + 0.16 * Math.sin(time * 2.739);
    const gust = 0.52 + 0.29 * Math.sin(time * 0.731) + 0.19 * Math.cos(time * 1.946);
    const depth = seaDepthAt(where('look-night-drift'));
    const wind = skyWind + 0.657 * sea + 0.718 * grass + 0.931 * snow + 0.581 * paper;
    // Hear the surf in the warm updraft just before the cape comes into view.
    const distantSea = skyWind * ramp((where('look-daybreak') - 0.42) / 0.56);
    const wave = (sea + 0.349 * distantSea) * (0.473 + 0.633 * swell);
    breeze(time, wind * (0.122 + 0.124 * gust) + 0.064 * roomTone + 0.056 * ether, 179 + 177 * gust);
    air(time, wind * (0.051 + 0.052 * gust), 387 + gust * 338 + 83 * snow);
    wash(time, 0.118 * wave + 0.078 * valley, 624 + 211 * swell);
    foam(time, 0.039 * wave * swell + 0.022 * valley);
    current(time, (0.159 + 0.11 * depth) * seaDepth, 261 - 159 * depth);
    still(
      time,
      (0.184 * ether + 0.257 * dark + 0.09 * roomTone + 0.116 * threshold + 0.028 * spiral) * (1 - 0.267 * swell),
      137 + 35 * gust - 42 * dark - 28 * spiral,
    );
    rail(time, railCar * 0.147, 237 + 72 * where('look-sea-rail'));
    const garden = salon * ramp((room - 0.646) * 8.69) * (1 - ramp((room - 0.877) * 8.54));
    rustle(time, (0.033 * grass + 0.026 * paper + 0.051 * garden) * gust);
    const across = leavingShadow || returningFromSky;
    swish(
      time,
      (across ? 0.069 : 0.081 + 0.078 * ether) * Math.sin(Math.PI * phase) +
        spiral * (0.053 + 0.021 * gust) +
        0.097 * rush,
      across ? 193 + 410 * reach : 261 + 566 * phase - 310 * spiral + 407 * rush,
    );
    if (railCar > 0.3 && time >= nextRail - 0.05) {
      const due = Math.max(time, nextRail);
      accent('breath', due, 224, 114, 0.297 * railCar, 0.17);
      accent('breath', due + 0.113, 484, 165, 0.214 * railCar, 0.136);
      accent('tone', due + 0.113, 307, 281, 0.007 * railCar, 0.187, 0.12);
      nextRail = due + 0.62 - 0.148 * where('look-sea-rail');
    }
    const embarking = from === 'hearth-ridge' && to === 'tidal-inlet';
    const returning = from === 'tidal-inlet' && to === 'hearth-ridge';
    const pull =
      sailingHome && phase >= 0.577 && phase <= 0.86
        ? oarTurns(returnStrokePhase(phase))
        : embarking || returning
          ? oarTurns(returning ? 1 - phase : phase)
          : -1;
    if (pull >= 0 && stroke >= 0 && Math.floor(stroke + 0.72) !== Math.floor(pull + 0.72) && time - lastDip > 0.351) {
      // First the two blades bite, then the water runs off the tips.
      for (const side of [-1, 1]) {
        const dip = time + (1 + side) * 0.021;
        accent('breath', dip, 986, 244, 0.147, 0.518, side * 0.634);
        accent('breath', dip + 0.263, 2097, 1077, 0.066, 0.403, side * 0.761);
        accent('tone', dip + 0.039, 202, 134, 0.009, 0.194, side * 0.483);
      }
      lastDip = time;
    }
    stroke = pull;
    if (sailingHome && !wasAbove && phase > 0.431) {
      accent('breath', time, 226, 1373, 0.139, 0.748, -0.214);
      accent('breath', time + 0.236, 873, 1965, 0.052, 0.483, 0.257);
    }
    if (wasAbove && dive && below >= 0.646) {
      accent('breath', time, 1870, 317, 0.142, 0.902, 0.061);
      accent('tone', time, 336, 125, 0.039, 0.393);
    }
    wasAbove = sailingHome ? phase > 0.431 : below < 0.646;
    if (time > nextDrop && (seaDepth > 0.17 || valley > 0.34)) {
      const f = seaDepth > 0.1 ? (depth > 0.646 ? 512 + 122 * swell : 422 - 184 * depth) : 1522;
      const angle = Math.random() - 0.5;
      const ringing = seaDepth > 0.1 && depth > 0.646;
      accent(
        'tone',
        time,
        f,
        f * (ringing ? 1.025 : 1.72),
        (ringing ? 0.006 : 0.011) * (seaDepth + valley),
        ringing ? 1.237 : 0.127,
        angle,
      );
      accent('tone', time + 0.091, f * 1.26, f * 1.871, 0.006 * (seaDepth + valley), 0.097, angle);
      nextDrop = time + 0.93 + Math.random() * 3.41;
    }
    if (time > nextWhale && seaDepth > 0.77 && depth > 0.231 && depth < 0.553) {
      accent('tone', time, 107, 69, 0.024, 3.982, -0.242);
      accent('tone', time + 0.318, 206, 138, 0.009, 2.764, 0.161);
      nextWhale = time + 17.4;
    }
    const high =
      from === 'prairie-aurora' && to === 'look-daybreak'
        ? phase
        : to === 'prairie-aurora' && from === 'look-daybreak'
          ? 1 - phase
          : 0;
    const beat = Math.floor((strokeAngle(clock) - Math.PI * 0.5) / (Math.PI * 2));
    const strength = strokePower(clock);
    const nearby = Math.max(
      Math.sin(high * Math.PI) * 0.92,
      skyWind * (0.464 + 0.456 * Math.sin(Math.PI * where('look-daybreak'))),
    );
    // The downstroke sweeps by once. A paused tab or a turn back
    // into view never queues up the sounds of missed wingbeats.
    if (clock > 0 && beat === wingAt + 1 && nearby > 0.24 && strength > 0.18) {
      const side = high > 0 ? 0.53 - high : 0.17 * Math.cos(clock * 0.61);
      const sound = nearby * strength;
      accent('breath', time, 679, 264, 0.096 * sound, 0.279, side);
      accent('breath', time + 0.061, 2120, 846, 0.038 * sound, 0.187, side * 0.44);
    }
    wingAt = beat;
    if (time > nextChirp && grass + valley > 0.49) {
      accent('tone', time, 2248, 3117, 0.004, 0.242, -0.55);
      accent('tone', time + 0.168, 2886, 2362, 0.004, 0.251, -0.51);
      nextChirp = time + 9 + 14 * Math.random();
    }
    if (salon > 0.79 && room > 0.493 && prevRoom <= 0.493 && time - lastLeaf > 0.934) {
      page();
      lastLeaf = time;
    }
    prevRoom = room;
    // Lifting the edge of the drawing sounds once in either direction.
    const panel = sketch > 0.67 ? where('look-crosswind') : -1;
    if (lastPanel >= 0 && panel >= 0 && panel >= 0.708 !== lastPanel >= 0.708 && time - lastLeaf > 0.613) {
      page();
      lastLeaf = time;
    }
    lastPanel = panel;
  };
  const abort = new AbortController();
  const { signal } = abort;
  const playing = new Set<HTMLMediaElement>();
  // A reader can remove a playing embed before its queued pause event
  // can reach the document. Observe removals only while media owns the mix.
  const removals = new MutationObserver(() => {
    for (const item of playing)
      if (!item.isConnected) {
        duck();
        break;
      }
  });
  function duck() {
    const time = context.currentTime;
    for (const node of playing) if (!node.isConnected || node.paused || node.ended) playing.delete(node);
    const quiet = Array.from(playing).some((v) => !v.muted && v.volume > 0);
    if (quiet) removals.observe(document.body, { subtree: true, childList: true });
    else removals.disconnect();
    level.gain.setTargetAtTime(quiet ? 0 : 0.59, time, 0.146);
    layers.gain.setTargetAtTime(
      reading ? 0.238 : document.querySelector('dialog[open],.scene-reading') ? 0.334 : 1,
      time,
      0.144,
    );
  }
  function visible() {
    if (document.hidden) {
      void context.suspend().catch(() => undefined);
    } else
      void context
        .resume()
        .then(duck)
        .catch(() => undefined);
  }
  let lastDetail = -1;
  function soundOf(event: Event) {
    const target = event.target;
    // A soft paper flick, a magnetic tick and a muffled displacement.
    // React to a deliberate action, never to an amount of underlying data.
    if (target instanceof Element && context.state === 'running' && context.currentTime - lastDetail > 0.276) {
      const at = context.currentTime;
      if (
        event.type === 'click' &&
        target.closest('.desk-display,.desk-catalog,.desk-strip button,.desk-print button')
      ) {
        lastDetail = at;
        accent('breath', at, 2340, 890, 0.077, 0.266, -0.16);
        accent('breath', at + 0.081, 747, 372, 0.066, 0.237, 0.27);
      } else if (event.type === 'click' && target.closest('.dive-nearer')) {
        lastDetail = at;
        accent('breath', at, 441, 102, 0.089, 1.12, 0.33);
        accent('tone', at + 0.113, 204, 346, 0.006, 0.362, -0.24);
        accent('tone', at + 0.281, 296, 579, 0.006, 0.306, -0.11);
      } else if (
        (event.type === 'change' && target.closest('.era-turn select')) ||
        (event.type === 'click' && target.closest('.era-turn button,.era-revisit'))
      ) {
        lastDetail = at;
        accent('breath', at, 1294, 431, 0.039, 0.14);
        accent('tone', at + 0.04, 722, 719, 0.006, 1.29, 0.094);
      }
    }
    if (
      event.target instanceof Element &&
      event.target.closest('.unfold-time,.journal-pages button,.fold-read,.folio nav button,.memory-star')
    )
      page();
    requestAnimationFrame(() => {
      if (!signal.aborted) duck();
    });
  }
  for (const type of ['play', 'pause', 'ended', 'volumechange']) {
    document.addEventListener(
      type,
      (e) => {
        if (e.target instanceof HTMLMediaElement) playing.add(e.target);
        duck();
      },
      { capture: true, signal },
    );
  }
  for (const type of ['click', 'close', 'change']) document.addEventListener(type, soundOf, { capture: true, signal });
  // Keyboard focus returns to the moving object after a note retracts.
  // The original click occurs too early to restore the ambient level.
  document.addEventListener('focusin', duck, { signal });
  document.addEventListener('visibilitychange', visible, { signal });
  document.querySelectorAll<HTMLMediaElement>('audio,video').forEach((media) => playing.add(media));
  listenToJourney = listen;
  const started = context.resume().then(() => {
    if (!signal.aborted) duck();
  });
  return {
    started,
    setReading(next: boolean) {
      if (signal.aborted || reading === next) return;
      reading = next;
      duck();
    },
    dispose() {
      if (signal.aborted) return;
      abort.abort();
      removals.disconnect();
      playing.clear();
      if (listenToJourney === listen) listenToJourney = undefined;
      level.gain.setTargetAtTime(0, context.currentTime, 0.031);
      window.setTimeout(() => {
        void context.close().catch(() => undefined);
      }, 186);
    },
  };
}
