import { AI_DIFFICULTY, LOCAL_PLAYER_ID, NAMES } from '../core/constants.js';
import { Player } from './Player.js';

export class GameState {
  constructor() {
    this.players = [];
    this.currentPlayerIndex = 0;
    this.currentBid = null;
    this.roundNumber = 1;
    this.state = 'MENU';
    this.config = {
      numPlayers: 4,
      dicePerPlayer: 5,
      lives: 3,
      difficulty: AI_DIFFICULTY.NORMAL,
    };
  }

  init() {
    this.players = [];
    this.roundNumber = 1;
    this.players.push(
      new Player(LOCAL_PLAYER_ID, 'You (Player)', true, this.config.dicePerPlayer, this.config.lives),
    );

    const availableNames = [...NAMES].sort(() => 0.5 - Math.random());
    for (let i = 1; i < this.config.numPlayers; i += 1) {
      this.players.push(
        new Player(i, availableNames.pop() ?? `Player ${i + 1}`, false, this.config.dicePerPlayer, this.config.lives),
      );
    }
    this.currentPlayerIndex = 0;
  }

  getActivePlayers() {
    return this.players.filter((player) => !player.isEliminated);
  }

  getTotalDiceInPlay() {
    return this.getActivePlayers().reduce((sum, player) => sum + player.totalDice, 0);
  }

  nextTurn() {
    let safety = 0;
    do {
      this.currentPlayerIndex = (this.currentPlayerIndex + 1) % this.players.length;
      safety += 1;
    } while (this.players[this.currentPlayerIndex].isEliminated && safety < 10);
  }
}
