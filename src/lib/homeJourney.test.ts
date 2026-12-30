import * as THREE from 'three';
import { describe, expect, it } from 'vite-plus/test';
import { journalDate, readHomeScroll, reflowHomeScroll } from './homeJourney';
import { swingPivot } from './evermeEnvironments/courtyard';
import { memoryHomeCamera, roomAngle, studyCatalogCamera, studyReadingCamera } from './evermeEnvironments/memoryHome';

describe('the home journey follows the actual reading positions', () => {
  const stops = [
    { at: 0, progress: 0, name: 'arrival' },
    { at: 350, progress: 0.28, name: 'present' },
    { at: 1600, progress: 0.7, name: 'memories' },
    { at: 1720, progress: 1, name: 'outlook' },
  ];
  it('reaches each chapter in either direction and clamps restored or overscrolled positions', () => {
    for (const point of [...stops, ...stops.slice().reverse()]) {
      expect(readHomeScroll(stops, point.at)).toEqual({ progress: point.progress, stop: point });
    }
    expect(readHomeScroll(stops, -80)?.progress).toBe(0);
    expect(readHomeScroll(stops, 9000)?.progress).toBe(1);
    expect(readHomeScroll(stops, 1719)?.stop.name).toBe('outlook');
    expect(readHomeScroll(stops, 1718)?.stop.name).toBe('memories');
    expect(readHomeScroll(stops, 975)?.progress).toBeCloseTo(0.49);
    expect(readHomeScroll(stops, 950)?.stop.name).toBe('present');
    expect(readHomeScroll(stops, 1000)?.stop.name).toBe('present');
    expect(readHomeScroll(stops, 1600)?.stop.name).toBe('memories');
    expect(readHomeScroll([], 0)).toBeUndefined();
  });

  it('keeps the current page or the actual position between landmarks after rotation', () => {
    const wide = stops.map((s, i) => ({ ...s, at: [0, 180, 540, 860][i] }));
    expect(reflowHomeScroll(stops, wide, 1600)).toBe(540);
    expect(reflowHomeScroll(wide, stops, 540)).toBe(1600);
    expect(reflowHomeScroll(stops, wide, 1660)).toBe(700);
    expect(reflowHomeScroll(stops, wide, 1720)).toBe(860);
    expect(reflowHomeScroll(stops, wide, 1900)).toBeUndefined();
    const expanded = [stops[0], stops[1], { ...stops[1], at: 550 }, ...stops.slice(2)];
    const compact = [wide[0], wide[1], { ...wide[1], at: 280 }, ...wide.slice(2)];
    expect(reflowHomeScroll(expanded, compact, 450)).toBe(230);
    expect(reflowHomeScroll(expanded, compact, 1075)).toBe(410);
  });

  it('keeps the active workbench, the journal and the sea window in view beside the reading column', () => {
    const subjects = [
      { progress: 0.15, point: new THREE.Vector3(-0.886, 1.431, -0.91) },
      { progress: 0.59, point: new THREE.Vector3(2.16, 0.96, 0.44) },
      { progress: 0.84, point: new THREE.Vector3(1.87, 2.1, -11.35) },
    ];
    for (const [w, h] of [
      [1280, 720],
      [390, 844],
    ]) {
      const portrait = w < 768;
      const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 320);
      const look = new THREE.Vector3();
      for (const { progress, point } of subjects) {
        memoryHomeCamera(progress, portrait, camera.position, look);
        camera.lookAt(look);
        camera.updateMatrixWorld();
        // On the phone the view through the window extends beyond the frame;
        // the visitor looks through its left half as the desktop looks through its centre.
        const subject = point.clone();
        if (progress === 0.84 && portrait) subject.x -= 2.4;
        const placement = subject.project(camera);
        expect(Math.abs(placement.x)).toBeLessThan(0.96);
        expect(Math.abs(placement.y)).toBeLessThan(0.96);
        if (portrait) expect(placement.y).toBeGreaterThan(-0.15);
        else expect(placement.x).toBeGreaterThan(0);
      }
    }
  });

  it('frames both ends of the swing at the dial and when a touch scroll centres the garden', () => {
    const look = new THREE.Vector3();
    for (const [width, height] of [
      [320, 844],
      [390, 844],
      [430, 932],
      [568, 920],
      [768, 1024],
    ]) {
      const aspect = width / height;
      for (const position of [0.792, 0.811, 0.827]) {
        const camera = new THREE.PerspectiveCamera(roomAngle(position, 0, aspect), aspect, 0.1, 320);
        memoryHomeCamera(position, true, camera.position, look);
        camera.lookAt(look);
        camera.updateMatrixWorld();
        for (const x of [-1.01, 1.01]) {
          for (const z of [-0.43, 0.43]) {
            const projected = new THREE.Vector3(swingPivot.x + x, 0.58, swingPivot.z + z).project(camera);
            expect(Math.abs(projected.x)).toBeLessThan(0.88);
            expect(Math.abs(projected.y)).toBeLessThan(0.72);
          }
        }
      }
      expect(roomAngle(0.811, 0, aspect, false)).toBe(45);
      expect(roomAngle(0.895, 0, aspect)).toBe(45);
    }
  });

  it('never crosses the window in desk-only mode, even at the end of the biography', () => {
    const eye = new THREE.Vector3();
    const look = new THREE.Vector3();
    for (const portrait of [false, true]) {
      for (let i = 0; i <= 100; i++) {
        memoryHomeCamera(i / 100, portrait, eye, look, false);
        expect(eye.z).toBeGreaterThan(2);
        expect(look.z).toBeLessThan(eye.z);
      }
      memoryHomeCamera(1, portrait, eye, look, true);
      expect(eye.z).toBeLessThan(-11);
    }
  });

  it('produces finite catalog and reading study camera poses and lifts toward the window near article end', () => {
    const eye = new THREE.Vector3();
    const look = new THREE.Vector3();
    const starLook = new THREE.Vector3();
    for (const portrait of [false, true]) {
      for (const bias of [-0.5, 0, 0.5]) {
        studyCatalogCamera(portrait, bias, eye, look);
        expect([...eye.toArray(), ...look.toArray()].every(Number.isFinite)).toBe(true);
      }
      studyReadingCamera(0, portrait, eye, look);
      expect([...eye.toArray(), ...look.toArray()].every(Number.isFinite)).toBe(true);
      studyReadingCamera(1, portrait, eye, starLook);
      expect([...eye.toArray(), ...starLook.toArray()].every(Number.isFinite)).toBe(true);
      expect(starLook.y).toBeGreaterThan(look.y);
      expect(starLook.z).toBeLessThan(look.z);
    }
  });
});

it('preserves the precision of journal dates even when a label is a range or not a calendar date', () => {
  expect(journalDate('2026-11', 'zh-CN')).toBe('2026年11月');
  expect(journalDate('2026-11-05', 'zh-CN')).toBe('2026年11月5日');
  expect(journalDate('2024-2026', 'en')).toBe('2024 – 2026');
  expect(journalDate('2025-02-29', 'zh-CN')).toBe('2025-02-29');
  expect(journalDate('一个秋天', 'zh-CN')).toBe('一个秋天');
});
