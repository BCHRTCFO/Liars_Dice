export class Player {
  constructor(id, name, isHuman, totalDice, lives) {
    this.id = id;
    this.name = name;
    this.isHuman = isHuman;
    this.totalDice = totalDice;
    this.lives = lives;
    this.dice = [];
    this.isEliminated = false;
    this.seatPosition = null;
    this.cupMesh = null;
    this.diceMeshes = [];
    this.nameplateElem = null;
  }

  rollDice() {
    this.dice = [];
    for (let i = 0; i < this.totalDice; i += 1) {
      this.dice.push(Math.floor(Math.random() * 6) + 1);
    }
    this.dice.sort((a, b) => a - b);
  }

  loseLife() {
    this.lives -= 1;
    if (this.lives <= 0) {
      this.isEliminated = true;
      this.totalDice = 0;
      this.dice = [];
    }
    this.updateNameplate();
  }

  updateNameplate() {
    if (!this.nameplateElem) return;
    let livesStr = '&#129656;'.repeat(Math.max(0, this.lives));
    if (this.isEliminated) livesStr = 'OUT';
    this.nameplateElem.querySelector('.lives').innerHTML = livesStr;
  }

  setStatus(text) {
    if (!this.nameplateElem) return;
    this.nameplateElem.querySelector('.status').innerHTML = text;
  }
}
