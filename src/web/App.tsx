import { useCallback, useState, useSyncExternalStore } from 'react';
import { ROOM_CODE } from '../shared/protocol';
import { Home } from './lobby/Home';
import { Join } from './lobby/Join';
import { rememberedToken, rememberSeat } from './memory';
import { Room } from './Room';

function subscribeToAddress(listener: () => void) {
  window.addEventListener('popstate', listener);
  return () => window.removeEventListener('popstate', listener);
}

function goTo(path: string) {
  window.history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function App() {
  const path = useSyncExternalStore(subscribeToAddress, () => window.location.pathname);
  const code = path.slice(1).toUpperCase();
  return ROOM_CODE.test(code) ? (
    <Table key={code} code={code} />
  ) : (
    <Home onSeated={enter} onVisit={(table) => goTo(`/${table}`)} />
  );
}

function enter(code: string, token: string, name: string) {
  rememberSeat(code, token, name);
  goTo(`/${code}`);
}

function Table({ code }: { code: string }) {
  const [token, setToken] = useState(() => rememberedToken(code));
  // The browser keeps the token, because it is what brings the player back to their seat.
  const leave = useCallback(() => goTo('/'), []);
  const loseSeat = useCallback(() => setToken(null), []);

  if (token) return <Room code={code} token={token} onLeave={leave} onUnknown={loseSeat} />;
  return <Join code={code} onSeated={setToken} onHome={() => goTo('/')} />;
}
