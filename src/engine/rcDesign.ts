export function rebarUnitWeightDiameter(diameterMm: number): number {
  if (!Number.isFinite(diameterMm) || diameterMm <= 0) {
    throw new RangeError("Rebar diameter must be positive.");
  }
  return (diameterMm * diameterMm) / 162;
}
