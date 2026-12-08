// Golden replays (PRD F10): the full output for fixed inputs is saved in
// test/__golden__/. If a change to decide() alters any decision, this test
// fails and shows the difference. When the change is intended, bump
// ENGINE_VERSION and refresh the files with `vitest run -u`.
import { describe, expect, it } from 'vitest';
import { decide } from '../src/decide.ts';
import { makeInput, morningNews } from './fixtures.ts';

const show = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? `${x}n` : x), 2);

describe('golden replays', () => {
  it('worked example, morning hold', async () => {
    await expect(show(decide(makeInput({ news: morningNews, runId: 'run_morning' }))))
      .toMatchFileSnapshot('./__golden__/worked-example-morning.json');
  });

  it('worked example, afternoon buy', async () => {
    await expect(show(decide(makeInput()))).toMatchFileSnapshot('./__golden__/worked-example-afternoon.json');
  });
});
