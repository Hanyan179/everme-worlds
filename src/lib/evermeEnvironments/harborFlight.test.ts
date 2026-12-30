// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { expect, it } from 'vite-plus/test';
import { harborStop } from '../voyage';
import { towerLight } from './baySpan';
import { comingHome } from './harbor';
import { harborHeight, portVisible } from './harborFlight';
import { harborWater, sailPosition } from './harborPosition';
import { bowLight } from './launchLights';
import { launchWake } from './launchWake';

it('keeps the tower, then the moving bow light, in frame before presenting the mooring', () => {
  const look = new T.Vector3();
  const boat = new T.Group();
  const point = new T.Vector3();
  for (const aspect of [320 / 896, 390 / 844, 768 / 1024, 4 / 3, 16 / 9, 844 / 390]) {
    const camera = new T.PerspectiveCamera(45, aspect, 0.1, 320);
    let extent = 0;
    for (let j = 361; j <= 568; j++) {
      const y = harborHeight(j / 1000);
      comingHome(y, aspect, camera.position, look, 0, 0);
      camera.lookAt(look);
      camera.updateMatrixWorld();
      const check = () => {
        point.project(camera);
        extent = Math.max(extent, Math.abs(point.x), Math.abs(point.y));
        expect(point.z).toBeLessThan(1);
      };
      if (j < 450) {
        point.set(...towerLight);
        check();
      } else if (j >= 511) {
        for (const time of [0, 2.6, 6.2, 12.494, 18.41, 37]) {
          sailPosition(boat, time, 0);
          boat.localToWorld(point.fromArray(bowLight));
          check();
        }
      }
      if (j < 546) expect(portVisible(y)).toBe(false);
    }
    expect(extent).toBeLessThan(0.93);
    expect(portVisible(harborHeight(harborStop))).toBe(true);
  }
});

it('reverses through the same poses without dipping under the water or jumping at the pier', () => {
  const eye = new T.Vector3(),
    aim = new T.Vector3(),
    before = new T.Vector3();
  for (const aspect of [390 / 844, 16 / 9]) {
    const poses: number[][] = [];
    let step = 0,
      clearance = Infinity;
    for (let i = 0; i <= 1100; i++) {
      const h = harborHeight(0.29 + 0.00027 * i);
      comingHome(h, aspect, eye, aim, 0.4, -0.3);
      if (i) step = Math.max(step, eye.distanceTo(before));
      clearance = Math.min(clearance, eye.y - harborWater);
      poses.push([...eye.toArray(), ...aim.toArray()]);
      before.copy(eye);
    }
    expect(step).toBeLessThan(1.2);
    expect(clearance).toBeGreaterThan(1);
    let error = 0;
    for (let i = 1100; i >= 0; i--) {
      comingHome(harborHeight(0.29 + 0.00027 * i), aspect, eye, aim, 0.4, -0.3);
      const reverse = [...eye.toArray(), ...aim.toArray()];
      for (let j = 0; j < reverse.length; j++) error = Math.max(error, Math.abs(reverse[j] - poses[i][j]));
    }
    expect(error).toBe(0);
  }
});

it('grows a wake along the actual keel, lets both crests decay and clears them on a seek', () => {
  const { advance, strength } = launchWake();
  const bearing = Math.PI / 2;
  const still = [0, 0, 0, 0];
  advance(0, 0, 0, bearing);
  advance(0.1, 0, -0.5, bearing);
  expect(strength.x).toBeGreaterThan(0);
  expect(strength.z).toBeCloseTo(0.5);
  expect(strength.y).toBe(0);
  const crest = strength.x;
  advance(0.2, 0, 0, bearing);
  expect(strength.x).toBeLessThan(crest);
  expect(strength.x).toBeGreaterThan(0);
  expect(strength.y).toBeGreaterThan(0);
  expect(strength.w).toBeCloseTo(0.5);
  for (let i = 3; i <= 45; i++) advance(i / 10, 0, 0, bearing);
  expect(strength.toArray()).toEqual(still);
  advance(4.6, 0, -1, bearing);
  advance(4.7, 0, 12, bearing);
  expect(strength.toArray()).toEqual(still);
  advance(4.8, 0, 11, bearing);
  advance(4.9, 0, 10, bearing, true);
  expect(strength.toArray()).toEqual(still);
});

it('does not treat waves at the berth as rowing or resurrect a trail after a pause', () => {
  const boat = new T.Group();
  const { strength, advance } = launchWake();
  for (let j = 0; j < 480; j++) {
    sailPosition(boat, j / 30, 0);
    advance(j / 30, boat.position.x, boat.position.z, boat.rotation.y);
  }
  expect(strength.lengthSq()).toBe(0);
  advance(16, 12, 21, 0);
  expect(strength.x).toBeGreaterThan(0);
  advance(20, 13, 21, 0);
  expect(strength.lengthSq()).toBe(0);
});
