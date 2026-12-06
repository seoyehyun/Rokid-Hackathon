import test from 'node:test';
import assert from 'node:assert/strict';
import { createCallTools } from '../../pages/object/tools.js';
import { toolDefinitions, matches } from '../src/tool-schema.js';

test('object guide tools pass the shared schema rules and expose only descriptors', () => {
  const tools = createCallTools(() => {}, () => {}, async () => ({ captured: true }));
  const definitions = toolDefinitions(tools);
  assert.deepEqual(definitions.map((d) => d.name).sort(), ['endConversation', 'guideToObject', 'lookAtSurroundings', 'setOrbColor']);
  assert.ok(!JSON.stringify(definitions).includes('execute'));
  const guide = definitions.find((d) => d.name === 'guideToObject');
  assert.ok(matches(guide.parameters, { label: 'mug', x: 0.1, y: 0.2, width: 0.3, height: 0.4 }));
  assert.ok(!matches(guide.parameters, { label: 'mug', x: 2, y: 0, width: 0.3, height: 0.4 }));
  assert.ok(!matches(guide.parameters, { label: 'mug', x: 0.1, y: 0.2, width: 0.3 }));
});

test('lookAtSurroundings reports the capture result and guideToObject clamps its box', async () => {
  let focus;
  const tools = createCallTools(() => {}, (label, box) => (focus = { label, box }), async () => ({ captured: true }));
  const signal = new AbortController().signal;
  const look = tools.find((t) => t.name === 'lookAtSurroundings');
  assert.deepEqual(await look.execute({}, { signal }), { captured: true });
  const guide = tools.find((t) => t.name === 'guideToObject');
  await guide.execute({ label: 'cup', x: 0.9, y: 0.5, width: 0.4, height: 0.3 }, { signal });
  assert.equal(focus.label, 'cup');
  assert.ok(focus.box.x + focus.box.width <= 1);
  const aborted = new AbortController();
  aborted.abort();
  await assert.rejects(look.execute({}, { signal: aborted.signal }));
});
