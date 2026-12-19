// Only reach the login page of the configured, available read-only service.
const inventoryOrigin = 'https://reservoir-mic-moisture-turn.trycloudflare.com';

export async function resolveInventoryLogin(request: typeof fetch = fetch): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await request(inventoryOrigin + '/ready', {
      credentials: 'omit', cache: 'no-store', redirect: 'error',
      referrerPolicy: 'no-referrer', signal: controller.signal,
    });
    if (!response.ok) return null;
    const status = await response.json();
    return status?.service === 'inventory-readonly' ? inventoryOrigin + '/' : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
