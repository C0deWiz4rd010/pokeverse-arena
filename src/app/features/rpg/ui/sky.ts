/** The sky shared by the battle backdrops, the title scene and the windows of indoor scenes. */

export const SKY_DAY = 'linear-gradient(180deg, #4c9fdc 0%, #79bdea 28%, #b4dcf4 52%, #e3f2f8 70%)';

const puff = (x: number, y: number): string =>
  `<path fill='#fff' d='M${x + 3} ${y}h4v1h2v1h3v2h-12v-1h1v-1h2z'/>` +
  `<path fill='#cfe2f2' d='M${x} ${y + 4}h12v1h-12z'/>`;

/** Two small clouds on a 96x16 tile of picture pixels; show it at 4 screen pixels each. */
export const CLOUD_TILE = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='96' height='16' shape-rendering='crispEdges'>${puff(6, 1)}${puff(56, 8)}</svg>`,
)}")`;
