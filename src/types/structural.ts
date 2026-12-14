export interface Node2D {
  id: string;
  x: number;
  y: number;
  restructured?: boolean;
  restraint: { ux: boolean; uy: boolean; rz: boolean };
}

export interface Element2D {
  id: string;
  nodeI: string;
  nodeJ: string;
  eModulusPa: number;
  areaM2: number;
  inertiaM4: number;
  udlLocalY?: number;
  pointLoadLocalY?: { p: number; aFromI: number };
}

export interface NodalLoad2D {
  nodeId: string;
  fx: number;
  fy: number;
  mz: number;
}

export interface StationResult2D {
  xLocal: number;
  axialN: number;
  shearV: number;
  momentM: number;
  deflectionVLocal: number;
}

export interface ElementResult2D {
  elementId: string;
  lengthM: number;
  localEndForces: number[];
  stations: StationResult2D[];
}

export interface Solve2DResult {
  converged: boolean;
  errorMessage?: string;
  nodalDisplacements: Record<string, { ux: number; uy: number; rz: number }>;
  supportReactions: Record<string, { rx: number; ry: number; mz: number }>;
  elements: ElementResult2D[];
  equilibriumResidual: {
    sumFx: number;
    sumFy: number;
    sumMzAboutOrigin: number;
  };
}
