import assert from 'node:assert/strict';
import test from 'node:test';
import { validateSvgText } from '../../../tools/lib/asset-validation.mjs';

const valid = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" width="8" height="8" shape-rendering="crispEdges" role="img" aria-labelledby="t d">\n<title id="t">Generated test</title><desc id="d">Six safe shapes.</desc>\n<rect fill="#000000" x="0" y="0" width="1" height="1"/><rect fill="#111111" x="1" y="1" width="1" height="1"/><rect fill="#222222" x="2" y="2" width="1" height="1"/><rect fill="#333333" x="3" y="3" width="1" height="1"/><rect fill="#444444" x="4" y="4" width="1" height="1"/><polygon fill="#555555" points="5,5 6,5 5,6"/>\n</svg>\n`;

test('Android generation rejects active SVG content', () => {
  const errors = validateSvgText(valid.replace('</svg>', '<script>bad()</script></svg>'), 'asset.svg');
  assert.ok(errors.some((error) => error.includes('script elements are forbidden')));
});

test('Android generation accepts the bounded passive SVG subset', () => {
  assert.deepEqual(validateSvgText(valid, 'asset.svg'), []);
});
