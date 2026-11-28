import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createSwrFetch, clearSupabaseCache } from './swrFetch';

const BASE = 'https://x.supabase.co';
const ok = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'application/json' } });

describe('swrFetch', () => {
  beforeEach(() => { clearSupabaseCache(); vi.useRealTimers(); });

  it('seconda lettura identica esce dalla memoria (nessuna rete)', async () => {
    const base = vi.fn(async () => ok('[1]'));
    const f = createSwrFetch(base as unknown as typeof fetch);
    const init = { headers: { Authorization: 'Bearer A' } };
    expect(await (await f(`${BASE}/rest/v1/payments?select=*`, init)).text()).toBe('[1]');
    expect(await (await f(`${BASE}/rest/v1/payments?select=*`, init)).text()).toBe('[1]');
    expect(base).toHaveBeenCalledTimes(1);
  });

  it('utenti diversi non condividono la memoria', async () => {
    const base = vi.fn(async (_i: unknown, init?: RequestInit) => ok(new Headers(init?.headers).get('authorization')!));
    const f = createSwrFetch(base as unknown as typeof fetch);
    await f(`${BASE}/rest/v1/payments`, { headers: { Authorization: 'Bearer A' } });
    const r = await f(`${BASE}/rest/v1/payments`, { headers: { Authorization: 'Bearer B' } });
    expect(await r.text()).toBe('Bearer B');
    expect(base).toHaveBeenCalledTimes(2);
  });

  it('una scrittura svuota la memoria', async () => {
    let n = 0;
    const base = vi.fn(async () => ok(String(++n)));
    const f = createSwrFetch(base as unknown as typeof fetch);
    await f(`${BASE}/rest/v1/payments`);
    await f(`${BASE}/rest/v1/payments`, { method: 'POST', body: '{}' });
    expect(await (await f(`${BASE}/rest/v1/payments`)).text()).toBe('3');
  });

  it('anche una chiamata a una edge function svuota la memoria', async () => {
    const base = vi.fn(async () => ok('x'));
    const f = createSwrFetch(base as unknown as typeof fetch);
    await f(`${BASE}/rest/v1/measurements`);
    await f(`${BASE}/functions/v1/agent-action`, { method: 'POST' });
    await f(`${BASE}/rest/v1/measurements`);
    expect(base).toHaveBeenCalledTimes(3);
  });

  it('errori e rpc e notifiche non vengono memorizzati', async () => {
    const base = vi.fn(async (i: unknown) => (String(i).includes('err') ? ok('no', 500) : ok('ok')));
    const f = createSwrFetch(base as unknown as typeof fetch);
    for (let k = 0; k < 2; k++) {
      expect((await f(`${BASE}/rest/v1/err`)).status).toBe(500);
      await f(`${BASE}/rest/v1/notifications`);
      await f(`${BASE}/rest/v1/rpc/get_vat_report`);
    }
    expect(base).toHaveBeenCalledTimes(6);
  });

  it('Accept diverso (single vs lista) = chiavi diverse', async () => {
    const base = vi.fn(async () => ok('x'));
    const f = createSwrFetch(base as unknown as typeof fetch);
    await f(`${BASE}/rest/v1/profiles`, { headers: { Accept: 'application/json' } });
    await f(`${BASE}/rest/v1/profiles`, { headers: { Accept: 'application/vnd.pgrst.object+json' } });
    expect(base).toHaveBeenCalledTimes(2);
  });

  it('dopo 15 s risponde subito dalla memoria e riscarica in sottofondo', async () => {
    vi.useFakeTimers();
    let n = 0;
    const base = vi.fn(async () => ok(String(++n)));
    const f = createSwrFetch(base as unknown as typeof fetch);
    await f(`${BASE}/rest/v1/leads`);
    vi.advanceTimersByTime(20_000);
    expect(await (await f(`${BASE}/rest/v1/leads`)).text()).toBe('1');
    await vi.runAllTimersAsync();
    expect(await (await f(`${BASE}/rest/v1/leads`)).text()).toBe('2');
  });

  it('oltre 10 minuti torna in rete', async () => {
    vi.useFakeTimers();
    let n = 0;
    const base = vi.fn(async () => ok(String(++n)));
    const f = createSwrFetch(base as unknown as typeof fetch);
    await f(`${BASE}/rest/v1/leads`);
    vi.advanceTimersByTime(11 * 60_000);
    expect(await (await f(`${BASE}/rest/v1/leads`)).text()).toBe('2');
  });

  it('offline: usa la copia anche se vecchia', async () => {
    vi.useFakeTimers();
    let fail = false;
    const base = vi.fn(async () => { if (fail) throw new TypeError('Failed to fetch'); return ok('cached'); });
    const f = createSwrFetch(base as unknown as typeof fetch);
    await f(`${BASE}/rest/v1/leads`);
    vi.advanceTimersByTime(11 * 60_000);
    fail = true;
    expect(await (await f(`${BASE}/rest/v1/leads`)).text()).toBe('cached');
  });
});
