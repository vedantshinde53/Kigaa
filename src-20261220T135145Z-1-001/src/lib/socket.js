import { io } from 'socket.io-client';
import { getStaffToken } from './api.js';

let socketInstance = null;

export function getSocket() {
  if (!socketInstance) {
    socketInstance = io({
      auth: { token: getStaffToken() },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: Infinity,
    });
  }
  return socketInstance;
}

export function joinStaffRoom(token) {
  const s = getSocket();
  s.auth = { token: token || '' };
  if (s.connected) {
    s.emit('join_staff', token || '');
  } else {
    s.connect();
  }
}
