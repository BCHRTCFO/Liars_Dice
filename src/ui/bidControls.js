export function setBidControlsEnabled(enabled) {
  document.getElementById('btn-bid')?.toggleAttribute('disabled', !enabled);
  document.getElementById('btn-challenge')?.toggleAttribute('disabled', !enabled);
}
