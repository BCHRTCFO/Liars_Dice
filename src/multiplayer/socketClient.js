import { io } from 'socket.io-client';

const DEFAULT_SOCKET_URL = 'http://localhost:3001';

export function createSocketClient() {
  const socket = io(import.meta.env.VITE_SOCKET_URL ?? DEFAULT_SOCKET_URL, {
    autoConnect: false,
    transports: ['websocket', 'polling'],
  });

  function connect() {
    if (!socket.connected && !socket.active) socket.connect();
    return socket;
  }

  function emitWithAck(eventName, payload = {}) {
    connect();
    return new Promise((resolve, reject) => {
      socket.timeout(7000).emit(eventName, payload, (error, response) => {
        if (error) {
          reject(new Error('Multiplayer server did not respond.'));
          return;
        }
        if (!response?.ok) {
          const serverError = response?.error ?? { message: 'Request failed.' };
          reject(Object.assign(new Error(serverError.message), { code: serverError.code }));
          return;
        }
        resolve(response);
      });
    });
  }

  return {
    socket,
    connect,
    emitWithAck,
  };
}
