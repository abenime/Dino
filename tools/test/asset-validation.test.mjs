import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyTrackerUrl, routeOmnibox, validateSvgText } from '../lib/asset-validation.mjs';

const validSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" width="8" height="8" shape-rendering="crispEdges" role="img" aria-labelledby="t d">
<title id="t">Test sprite</title><desc id="d">Six integer squares.</desc>
<rect fill="#000000" x="0" y="0" width="1" height="1"/><rect fill="#111111" x="1" y="1" width="1" height="1"/><rect fill="#222222" x="2" y="2" width="1" height="1"/><rect fill="#333333" x="3" y="3" width="1" height="1"/><rect fill="#444444" x="4" y="4" width="1" height="1"/><polygon fill="#555555" points="5,5 6,5 5,6"/>
</svg>
`;

test('accepts a passive integer-grid SVG', () => {
  assert.deepEqual(validateSvgText(validSvg, 'valid.svg'), []);
});

test('rejects scripts and event handlers', () => {
  const malicious = validSvg.replace('</svg>', '<script>bad()</script><rect onload="bad()" fill="#FFFFFF" x="0" y="0" width="1" height="1"/></svg>');
  const errors = validateSvgText(malicious, 'malicious.svg').join('\n');
  assert.match(errors, /script elements are forbidden/);
  assert.match(errors, /event attributes are forbidden/);
});

test('rejects external references and active image elements', () => {
  const referenced = validSvg.replace('</svg>', '<image href="https://example.org/pixel.png"/></svg>');
  const errors = validateSvgText(referenced, 'referenced.svg').join('\n');
  assert.match(errors, /references are forbidden/);
  assert.match(errors, /active or reference-capable elements are forbidden/);
});

test('rejects fractional geometry and missing crisp rendering', () => {
  const fractional = validSvg.replace('shape-rendering="crispEdges" ', '').replace('x="1"', 'x="1.5"');
  const errors = validateSvgText(fractional, 'fractional.svg').join('\n');
  assert.match(errors, /crispEdges/);
  assert.match(errors, /integer-grid/);
});

test('tracker matching respects DNS label boundaries', () => {
  const entries = [{ domain: 'doubleclick.net', includeSubdomains: true }];
  assert.deepEqual(classifyTrackerUrl('https://a.doubleclick.net/x', entries), {
    decision: 'block', normalizedHost: 'a.doubleclick.net', matchedDomain: 'doubleclick.net'
  });
  assert.deepEqual(classifyTrackerUrl('https://notdoubleclick.net/x', entries), {
    decision: 'allow', normalizedHost: 'notdoubleclick.net', matchedDomain: null
  });
  assert.deepEqual(classifyTrackerUrl('https://example.org/?next=doubleclick.net', entries), {
    decision: 'allow', normalizedHost: 'example.org', matchedDomain: null
  });
});

test('omnibox routing blocks active schemes and defaults hosts to TLS', () => {
  assert.deepEqual(routeOmnibox('javascript:alert(1)'), { action: 'reject', reason: 'blocked-scheme' });
  assert.deepEqual(routeOmnibox('example.com'), { action: 'navigate', uri: 'https://example.com/' });
  assert.deepEqual(routeOmnibox('two words'), {
    action: 'search',
    query: 'two words',
    uri: 'https://duckduckgo.com/?q=two%20words'
  });
});
