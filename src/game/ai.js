import { AI_DIFFICULTY } from '../core/constants.js';

export function shouldChallengeBid({ aiPlayer, currentBid, totalDiceInPlay, difficulty }) {
  if (!currentBid) return false;

  const totalUnknownDice = totalDiceInPlay - aiPlayer.totalDice;
  const bidQuantity = currentBid.quantity;
  const bidFace = currentBid.faceValue;
  const aiHas = aiPlayer.dice.filter((die) => die === bidFace).length;
  const needed = bidQuantity - aiHas;
  const expected = totalUnknownDice * (1 / 6);

  if (bidQuantity > totalDiceInPlay) return true;
  if (difficulty === AI_DIFFICULTY.EASY) return Math.random() < 0.2 || needed > totalUnknownDice;
  if (difficulty === AI_DIFFICULTY.NORMAL) return needed > expected + 1.5;

  return needed > expected + 0.5 || Math.random() < 0.1;
}
