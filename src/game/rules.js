export function isHigherBid(nextBid, currentBid) {
  if (!currentBid) return true;
  if (nextBid.quantity < currentBid.quantity) return false;
  if (nextBid.quantity === currentBid.quantity && nextBid.face <= currentBid.faceValue) return false;
  return true;
}

export function getNextBidSuggestion(currentBid) {
  if (!currentBid) return { qty: 1, face: 2 };

  let qty = currentBid.quantity;
  let face = currentBid.faceValue + 1;
  if (face > 6) {
    face = 2;
    qty += 1;
  }
  return { qty, face };
}
