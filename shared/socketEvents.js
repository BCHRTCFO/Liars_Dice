export const CLIENT_EVENTS = {
  CREATE_ROOM: 'create_room',
  JOIN_ROOM: 'join_room',
  MATCH_ROOM: 'match_room',
  RECONNECT_ROOM: 'reconnect_room',
  LEAVE_ROOM: 'leave_room',
  SET_PLAYER_READY: 'set_player_ready',
  START_GAME: 'start_game',
  GAME_ACTION: 'game_action',
};

export const SERVER_EVENTS = {
  ROOM_JOINED: 'room_joined',
  ROOM_UPDATED: 'room_updated',
  ROOM_ERROR: 'room_error',
  PLAYER_JOINED: 'player_joined',
  PLAYER_LEFT: 'player_left',
  HOST_CHANGED: 'host_changed',
  GAME_STARTED: 'game_started',
  GAME_STATE_UPDATED: 'game_state_updated',
};

export const ROOM_ERROR_CODES = {
  ROOM_NOT_FOUND: 'ROOM_NOT_FOUND',
  ROOM_FULL: 'ROOM_FULL',
  ROOM_ALREADY_STARTED: 'ROOM_ALREADY_STARTED',
  INVALID_ROOM_CODE: 'INVALID_ROOM_CODE',
  INVALID_SETTINGS: 'INVALID_SETTINGS',
  NOT_HOST: 'NOT_HOST',
  ACTION_NOT_ALLOWED: 'ACTION_NOT_ALLOWED',
  NOT_ENOUGH_PLAYERS: 'NOT_ENOUGH_PLAYERS',
};
