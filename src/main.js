import './styles/global.css';
import './styles/game.css';
import './styles/lobby.css';
import './game/localGameController.js';
import { initMultiplayerController } from './multiplayer/multiplayerController.js';

window.boneDiceMultiplayer = initMultiplayerController();
