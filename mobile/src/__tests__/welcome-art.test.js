/** M2.1g: one drawing for web and mobile; vector only, so it stays sharp at any density. JS: reads a file, as r19-config. */
const fs = require('node:fs');
const path = require('node:path');

const { WELCOME_ART } = require('../ui/welcome-art');

it('is the SVG of the web, with no raster image or font inside', () => {
  const web = path.join(__dirname, '../../../frontend/public/images/learner/welcome-illustration.svg');
  expect(WELCOME_ART).toBe(fs.readFileSync(web, 'utf8'));
  expect(WELCOME_ART).not.toMatch(/<(image|text|foreignObject|style|script)\b|data:|href=/);
});
