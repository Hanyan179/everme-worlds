import * as THREE from 'three';
import { describe, expect, it } from 'vite-plus/test';
import { cometFleet } from './cometFleet';
import { createCometFlight, flyShuttle } from './evermeEnvironments/cometFlight';
import { createProjectShuttle, projectSeed } from './evermeEnvironments/projectWake';

const published = Array.from({ length: 11 }, (_, i) => ({ id: 'project-' + i, name: 'Project ' + i }));
const optics = () => ({ u_time: { value: 0 }, u_opacity: { value: 1 }, u_pixelRatio: { value: 1 } });

describe('a published project has one escort in the comet formation', () => {
  it('retains publication order after the preferred project and never assigns a ship to an unknown or withdrawn project', () => {
    expect(cometFleet([], 'project-0', 'project-0', true)).toBeUndefined();
    expect(cometFleet(published, 'project-9', 'missing', true)).toBeUndefined();
    expect(cometFleet(published, 'removed', 'project-0', true)).toBeUndefined();
    expect(cometFleet(published, 'project-9', 'project-0', false)).toBeUndefined();
    expect(cometFleet(published, 'project-9', 'project-9', false)?.formation.map((p) => p.id)).toEqual(['project-9']);
    const fleet = cometFleet(published, 'project-9', 'project-10', true);
    expect(fleet?.members[0].id).toBe('project-9');
    expect(fleet?.offset).toBe(8);
    expect(fleet?.formation.map((p) => p.id)).toEqual(['project-7', 'project-8', 'project-10']);
    expect(new Set(fleet?.members.map((p) => p.id)).size).toBe(published.length);
  });
  it('gives each project reproducible motion, distinct phases, and a stationary reduced-motion pose', () => {
    const ship = new THREE.Group(),
      other = new THREE.Group(),
      atStart = new THREE.Vector3();
    flyShuttle(ship, 0, projectSeed('site'), 0, false);
    atStart.copy(ship.position);
    flyShuttle(other, 0, projectSeed('another'), 0, false);
    expect(other.position.distanceTo(atStart)).toBeGreaterThan(0.01);
    flyShuttle(ship, 0, projectSeed('site'), 4, false);
    expect(atStart.distanceTo(ship.position)).toBeGreaterThan(0.13);
    flyShuttle(ship, 0, projectSeed('site'), 0, false);
    expect(ship.position.equals(atStart)).toBe(true);
    const uniforms = optics(),
      work = createProjectShuttle(uniforms, 'site');
    const surface = work.group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    expect(surface.material.uniforms.u_time).toBe(uniforms.u_time);
    expect(surface.material.blending).toBe(THREE.AdditiveBlending);
    expect(surface.material.depthWrite).toBe(false);
    work.dispose();
  });
  it('fits the current group into desktop and narrow views and represents every remaining project at a distance', () => {
    for (const [width, height] of [
      [1280, 720],
      [390, 844],
      [320, 640],
    ]) {
      const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 320),
        look = new THREE.Vector3();
      const flight = createCometFlight(optics()),
        head = new THREE.Vector3();
      for (const id of ['project-0', 'project-4', 'project-10']) {
        const fleet = cometFleet(published, 'project-0', id, true);
        if (!fleet) throw Error('Expected project');
        flight.update(fleet, 0, 1, true, width < 768);
        const distant = flight.group.children.find((c): c is THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> => c instanceof THREE.Points);
        expect(distant?.geometry.getAttribute('position').count).toBe(published.length - fleet.formation.length);
        expect(flight.group.children.filter((c) => c instanceof THREE.Group)).toHaveLength(fleet.formation.length);
        for (const near of [0, 1]) {
          expect(flight.camera(head, fleet, camera.aspect, 42, width < 768, near, camera.position, look)).toBe(true);
          camera.lookAt(look);
          camera.updateMatrixWorld();
          const points: { id: string; x: number; y: number; visible: boolean }[] = [];
          flight.project(camera, width, height, (id, x, y, visible) => points.push({ id, x, y, visible }));
          for (const point of near ? points.filter((p) => p.id === id) : points) {
            expect(point.visible).toBe(true);
            expect(point.y).toBeGreaterThan(height * 0.08);
            expect(point.y).toBeLessThan(height * (width < 768 ? 0.54 : 0.85));
            expect(point.x).toBeGreaterThan(width * (width < 768 ? 0.03 : 0.35));
          }
          if (!near)
            for (const [i, p] of points.entries())
              for (const q of points.slice(i + 1)) {
                expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(35);
              }
        }
      }
      flight.dispose();
    }
  });
});
