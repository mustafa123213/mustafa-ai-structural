export interface AxialSteelCheck {
  demandKN: number;
  capacityKN: number;
  demandCapacityRatio: number;
  status: "PASS" | "FAIL";
}

export function axialSteelCheck(demandKN: number, capacityKN: number): AxialSteelCheck {
  if (capacityKN <= 0) {
    throw new RangeError("Steel capacity must be positive.");
  }
  const ratio = demandKN / capacityKN;
  return {
    demandKN,
    capacityKN,
    demandCapacityRatio: ratio,
    status: ratio <= 1 ? "PASS" : "FAIL",
  };
}
