// SPDX-License-Identifier: AGPL-3.0-only
import './FirstLight.css';

// The first response can be painted before any JavaScript module arrives.
// Project the same two arms as the opening camera, reusing one dust trail
// in both colours. Integer coordinates keep the serialized SVG small.
function firstArc() {
  let seed = 15277;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const paths = ['', '', ''];
  for (let i = 0; i < 592; i++) {
    const trail = random();
    const angle = 3.31 * trail;
    const scatter = (5 + Math.pow(random(), 2.1) * 133) * (0.43 + trail * 0.81);
    const split = (i % 2 ? 1 : -1) * 37 * Math.sin(trail * 2.94);
    const r = 294 + split + (random() - 0.5) * scatter + 13 * Math.sin(4 * angle) * trail;
    const x = Math.round(Math.cos(angle) * r);
    const y = Math.round(Math.sin(angle) * r + (random() - 0.5) * scatter);
    const group = random() * 0.47 + trail * 0.65;
    paths[group < 0.33 ? 0 : group < 0.69 ? 1 : 2] += 'M' + x + ' ' + y + 'h1';
  }
  return paths;
}
const arc = firstArc();

export default function FirstLight() {
  return (
    <svg className="first-light" viewBox="-500 -500 1000 1000" fill="none" aria-hidden="true">
      <defs>
        {['var(--twin-blue)', 'var(--twin-gold)'].map((color, i) => (
          <radialGradient id={'dawn-halo-' + i} key={color}>
            <stop stopColor="var(--color-white)" />
            <stop offset=".06" stopColor="var(--color-white)" stopOpacity=".95" />
            <stop offset=".17" stopColor={color} stopOpacity=".78" />
            <stop offset=".396" stopColor={color} stopOpacity=".218" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </radialGradient>
        ))}
        <g id="dawn-orbit" strokeLinecap="round">
          <path d={arc[2]} opacity=".25" strokeWidth="1.96" />
          <path d={arc[1]} opacity=".55" strokeWidth="2.43" />
          <path d={arc[0]} opacity=".97" strokeWidth="3.05" />
        </g>
      </defs>
      <g transform="scale(1 .46) rotate(-10.54)">
        <use href="#dawn-orbit" stroke="var(--twin-cool-dust)" />
        <use href="#dawn-orbit" stroke="var(--twin-cool-edge)" opacity=".54" transform="scale(1.022 .958) rotate(2)" />
        <use href="#dawn-orbit" stroke="var(--twin-warm-edge)" opacity=".67" transform="scale(.966 1.02) rotate(176)" />
        <use href="#dawn-orbit" stroke="var(--twin-warm-dust)" transform="rotate(180)" />
      </g>
      <g transform="translate(298 -25)">
        <circle r="57" fill="url(#dawn-halo-0)" />
        <circle r="5" fill="var(--color-white)" />
        <path stroke="var(--twin-cool-edge)" opacity=".82" d="M-34 0H34M0-29V29" />
      </g>
      <g transform="translate(-279 22)">
        <circle r="45" fill="url(#dawn-halo-1)" />
        <circle r="4" fill="var(--twin-light)" />
        <path stroke="var(--twin-warm-edge)" opacity=".67" d="M-23 0H23M0-20V20" />
      </g>
    </svg>
  );
}
