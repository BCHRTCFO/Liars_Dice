import { createRoomStore } from './server/rooms/roomStore.js';
import { createRoomService } from './server/rooms/roomService.js';

const store = createRoomStore();
const service = createRoomService(store);

const r1 = service.createRoom({ socketId: 'host1', playerName: 'Host', settings: {} });
service.joinRoom({ socketId: 'guest1', roomCode: r1.room.code, playerName: 'Guest' });
service.setPlayerReady({ socketId: 'guest1', ready: true });

const res = service.startGame({ socketId: 'host1' });
console.log(JSON.stringify(res.initialGameState.playerDice));
