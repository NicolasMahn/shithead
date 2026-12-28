import type { TableOptions } from '../game/options';
import type { RoomInvitation } from '../shared/protocol';

/** What the server said, or that it said no, or that nothing came back. */
type Answer<T> = { outcome: 'ok'; body: T } | { outcome: 'refused' | 'unreachable' };

const GIVE_UP_MS = 10_000;
const RETRY_MS = 2000;

async function request<T>(path: string, body?: unknown): Promise<Answer<T>> {
  try {
    const response = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : null,
      signal: AbortSignal.timeout(GIVE_UP_MS),
    });
    // While the server restarts, the proxy answers for it. Too many requests are fine later.
    if (response.status >= 500 || response.status === 429) return { outcome: 'unreachable' };
    if (!response.ok) return { outcome: 'refused' };
    const text = await response.text();
    return { outcome: 'ok', body: (text ? JSON.parse(text) : null) as T };
  } catch {
    return { outcome: 'unreachable' };
  }
}

/** Asks until there is an answer. Only for what may arrive twice. */
async function insist<T>(signal: AbortSignal, path: string, body?: unknown): Promise<Answer<T>> {
  let answer = await request<T>(path, body);
  while (answer.outcome === 'unreachable' && !signal.aborted) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    if (!signal.aborted) answer = await request<T>(path, body);
  }
  return answer;
}

/** Null if it did not work. */
export async function openTable(name: string, options: TableOptions) {
  const answer = await request<{ code: string; token: string }>('/api/rooms', { name, options });
  return answer.outcome === 'ok' ? answer.body : null;
}

/** Whether there was a seat left. The token becomes the player's secret. */
export async function joinTable(code: string, name: string, token: string, signal: AbortSignal) {
  const answer = await insist<null>(signal, `/api/rooms/${code}/players`, { name, token });
  return answer.outcome === 'ok';
}

/** Null if there is no such table. */
export async function invitationTo(code: string, signal: AbortSignal) {
  const answer = await insist<RoomInvitation>(signal, `/api/rooms/${code}`);
  return answer.outcome === 'ok' ? answer.body : null;
}
