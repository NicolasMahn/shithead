import { useCallback, useState, useSyncExternalStore } from 'react';
import { ROOM_CODE } from '../shared/protocol';
import { Home } from './lobby/Home';
import { Join } from './lobby/Join';
import { forgetSeat, rememberedToken, rememberSeat } from './memory';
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
  const leave = useCallback(() => {
    forgetSeat(code);
    goTo('/');
  }, [code]);
  const loseSeat = useCallback(() => {
    forgetSeat(code);
    setToken(null);
  }, [code]);

  if (token) return <Room code={code} token={token} onLeave={leave} onUnknown={loseSeat} />;
  return (
    <Join
      code={code}
      onSeated={(newToken, name) => {
        rememberSeat(code, newToken, name);
        setToken(newToken);
      }}
      onHome={() => goTo('/')}
    />
  );
}
