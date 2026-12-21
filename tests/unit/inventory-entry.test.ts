import { expect, it } from 'vitest';
import { resolveInventoryLogin } from '../../src/utils/inventory-entry';

it('only navigates to the approved read-only service when available', async () => {
  const url = await resolveInventoryLogin(async () => Response.json({service:'inventory-readonly',next:'https://example.com'}));
  expect(url).toBe('https://inventory.frankofswing.com/');
});

it('stays on the entry page if the service is unavailable or replaced', async () => {
  for (const result of [new Response('unavailable',{status:503}),Response.json({service:'other'}),new Response('<html>')]) {
    expect(await resolveInventoryLogin(async () => result)).toBeNull();
  }
  expect(await resolveInventoryLogin(async () => { throw new Error('offline'); })).toBeNull();
});

it('retries a connection failure once on the same fixed host', async () => {
  const calls: string[] = [];
  const url = await resolveInventoryLogin(async input => {
    calls.push(String(input));
    if (calls.length === 1) throw new TypeError('connection closed');
    return Response.json({service:'inventory-readonly'});
  });
  expect(calls).toEqual(Array(2).fill('https://inventory.frankofswing.com/ready'));
  expect(url).toBe('https://inventory.frankofswing.com/');
});
