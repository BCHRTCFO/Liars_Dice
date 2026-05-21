export function getResponsiveFov(baseFov, width, height) {
  const aspect = width / height;
  if (aspect >= 1) return baseFov;

  const rad = (baseFov * Math.PI) / 360;
  const newRad = Math.atan(Math.tan(rad) / aspect);
  return Math.min((newRad * 360) / Math.PI, 105);
}
