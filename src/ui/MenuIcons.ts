// Inline paths keep the animated Three.js stage independent of the menu artwork.
const paths = {
  play: 'M6 4v16l14-8z',
  team: 'M2 20v-1a6 6 0 0 1 12 0v1M16 13q6 0 6 7M8 4a3.5 3.5 0 1 0 .01 0M16 4a3.5 3.5 0 0 1 0 7',
  arsenal: 'M2 8h15v5H9l-3 6H2l3-6H2zM17 10h5M9 6h5v2M12 14l2 4h3l-2-4',
  settings: 'M9 3l.5-2h5l.5 2 3 2 2-.3 2 4-1.6 1.6v3.4l1.6 1.6-2 4-2-.3-3 2-.5 2h-5L9 21l-3-2-2 .3-2-4 1.6-1.6v-3.4L2 8.7l2-4 2 .3zM12 8a4 4 0 1 0 .01 0',
  local: 'M4 19Q1 19 3 10T12 6Q19 3 21 10T20 19Q18 19 16 16H8Q6 19 4 19ZM6 11h4m-2-2v4m7-1h.1m2-2h.1',
  net: 'M12 2a10 10 0 1 0 .01 0M12 2a4 10 0 1 0 .01 0M2 12h20',
  target: 'M12 4a8 8 0 1 0 .01 0M12 2v5m0 10v5M2 12h5m10 0h5M12 11a1 1 0 1 0 .01 0',
  clock: 'M12 5a8.5 8.5 0 1 0 .01 0M10 2h4M12 9v5l3 1M18 7l2-2',
};

export function menuIcon(name: keyof typeof paths): string {
  return `<svg class="cm-icon" viewBox="0 0 24 24" aria-hidden="true"
    fill="${name === 'play' ? 'currentColor' : 'none'}" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}

const plastic = {
  amber: ['#ffd679', '#ffb033', '#cb661c', '#ffebac'],
  blue: ['#8cc6ff', '#3688e5', '#2353a7', '#b8e4ff'],
  red: ['#ff9282', '#ed5243', '#ab3230', '#ffb5a3'],
};

function brick(color: keyof typeof plastic, x = 0, y = 0): string {
  const [top, face, side, highlight] = plastic[color];
  const studs = [[25, 7], [14, 12], [36, 12], [25, 17]].map(([cx, cy]) =>
    `<path fill="${face}" d="M${cx - 5} ${cy}v3a5 2.4 0 0 0 10 0v-3"/>
     <ellipse cx="${cx}" cy="${cy}" rx="5" ry="2.4" fill="${highlight}"/>`,
  );
  return `<g transform="translate(${x} ${y})">
    <path fill="${face}" d="M1 15L25 25V48L1 38Z"/>
    <path fill="${side}" d="M25 25L49 15V38L25 48Z"/>
    <path fill="${top}" d="M1 15L25 5L49 15L25 25Z"/>
    <path fill="none" stroke="${highlight}" d="M1 15L25 25L49 15"/>
    ${studs.join('')}</g>`;
}

export const menuLogo = `<svg class="cm-logo" viewBox="0 0 50 51" aria-hidden="true">${brick('amber')}</svg>`;
export const modeIcons = {
  tdm: `<svg viewBox="0 0 112 57" aria-hidden="true">
    ${brick('blue', 0, 4)}${brick('red', 62, 4)}
    <path fill="#f3f5ff" d="M58 10L47 31h7l-3 15 13-21h-7z"/></svg>`,
  ffa: `<svg viewBox="0 0 112 57" aria-hidden="true">
    <path stroke="#a1b3c9" fill="none" stroke-width="2" d="M35 10h-8v8m50-8h8v8M35 47h-8v-8m50 8h8v-8"/>
    ${brick('amber', 31, 4)}</svg>`,
};
