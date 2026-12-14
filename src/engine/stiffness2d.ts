import type {
  Element2D,
  NodalLoad2D,
  Node2D,
  Solve2DResult,
  StationResult2D,
} from "../types/structural";

function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const candidate = Math.abs(M[row][col]);
      if (candidate > maxVal) {
        maxVal = candidate;
        pivotRow = row;
      }
    }

    if (!Number.isFinite(maxVal) || maxVal < 1e-10) return null;
    if (pivotRow !== col) [M[col], M[pivotRow]] = [M[pivotRow], M[col]];

    const pivot = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= pivot;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      for (let j = col; j <= n; j++) M[row][j] -= factor * M[col][j];
    }
  }
  const solution = M.map((row) => row[n]);
  return solution.every(Number.isFinite) ? solution : null;
}

function matMul(A: number[][], B: number[][]): number[][] {
  return A.map((row) =>
    Array.from({ length: B[0].length }, (_, j) =>
      row.reduce((sum, value, k) => sum + value * B[k][j], 0),
    ),
  );
}

function matVec(A: number[][], v: number[]): number[] {
  return A.map((row) => row.reduce((sum, value, i) => sum + value * v[i], 0));
}

function transpose(A: number[][]): number[][] {
  return A[0].map((_, j) => A.map((row) => row[j]));
}

export function solve2DFrame(
  nodes: Node2D[],
  elements: Element2D[],
  nodalLoads: NodalLoad2D[],
): Solve2DResult {
  const empty = (errorMessage: string): Solve2DResult => ({
    converged: false,
    errorMessage,
    nodalDisplacements: {},
    supportReactions: {},
    elements: [],
    equilibriumResidual: { sumFx: 0, sumFy: 0, sumMzAboutOrigin: 0 },
  });

  const nodeIndex = new Map(nodes.map((node, i) => [node.id, i]));
  if (nodeIndex.size !== nodes.length) return empty("Node IDs must be unique.");
  for (const node of nodes) {
    if (!Number.isFinite(node.x) || !Number.isFinite(node.y)) {
      return empty(`Node (${node.id}) has invalid coordinates.`);
    }
  }
  for (const load of nodalLoads) {
    if (!nodeIndex.has(load.nodeId)) return empty(`Load references missing node (${load.nodeId}).`);
    if (![load.fx, load.fy, load.mz].every(Number.isFinite)) {
      return empty(`Load at node (${load.nodeId}) contains a non-finite value.`);
    }
  }
  const totalDofs = nodes.length * 3;
  const K = Array.from({ length: totalDofs }, () => Array(totalDofs).fill(0));
  const F = Array(totalDofs).fill(0);

  for (const load of nodalLoads) {
    const i = nodeIndex.get(load.nodeId);
    if (i === undefined) continue;
    F[i * 3] += load.fx;
    F[i * 3 + 1] += load.fy;
    F[i * 3 + 2] += load.mz;
  }

  const cache: {
    element: Element2D;
    length: number;
    c: number;
    s: number;
    kLocal: number[][];
    T: number[][];
    fEqLocal: number[];
    dofs: number[];
  }[] = [];

  for (const element of elements) {
    const iIndex = nodeIndex.get(element.nodeI);
    const jIndex = nodeIndex.get(element.nodeJ);
    if (iIndex === undefined || jIndex === undefined) {
      return empty(`Element (${element.id}) references a missing node.`);
    }

    const nodeI = nodes[iIndex];
    const nodeJ = nodes[jIndex];
    const dx = nodeJ.x - nodeI.x;
    const dy = nodeJ.y - nodeI.y;
    const L = Math.hypot(dx, dy);
    if (!Number.isFinite(L) || L < 1e-9) {
      return empty(`Element (${element.id}) has a zero or invalid length.`);
    }
    if (!Number.isFinite(element.eModulusPa) || element.eModulusPa <= 0 ||
        !Number.isFinite(element.areaM2) || element.areaM2 <= 0 ||
        !Number.isFinite(element.inertiaM4) || element.inertiaM4 <= 0) {
      return empty(`Element (${element.id}) has invalid material or section properties.`);
    }
    if (element.udlLocalY !== undefined && !Number.isFinite(element.udlLocalY)) {
      return empty(`Element (${element.id}) has an invalid distributed load.`);
    }
    if (element.pointLoadLocalY) {
      const { p, aFromI } = element.pointLoadLocalY;
      if (!Number.isFinite(p) || !Number.isFinite(aFromI) || aFromI < 0 || aFromI > L) {
        return empty(`Element (${element.id}) has an invalid point load or load position.`);
      }
    }

    const c = dx / L;
    const s = dy / L;
    const EA_L = element.eModulusPa * element.areaM2 / L;
    const EI = element.eModulusPa * element.inertiaM4;
    const k22 = 12 * EI / (L ** 3);
    const k23 = 6 * EI / (L ** 2);
    const k33 = 4 * EI / L;
    const k36 = 2 * EI / L;

    const kLocal = [
      [EA_L, 0, 0, -EA_L, 0, 0],
      [0, k22, k23, 0, -k22, k23],
      [0, k23, k33, 0, -k23, k36],
      [-EA_L, 0, 0, EA_L, 0, 0],
      [0, -k22, -k23, 0, k22, -k23],
      [0, k23, k36, 0, -k23, k33],
    ];

    const T = [
      [c, s, 0, 0, 0, 0],
      [-s, c, 0, 0, 0, 0],
      [0, 0, 1, 0, 0, 0],
      [0, 0, 0, c, s, 0],
      [0, 0, 0, -s, c, 0],
      [0, 0, 0, 0, 0, 1],
    ];

    const fEqLocal = Array(6).fill(0);
    if (element.udlLocalY !== undefined) {
      const w = element.udlLocalY;
      fEqLocal[1] += w * L / 2;
      fEqLocal[2] += w * L * L / 12;
      fEqLocal[4] += w * L / 2;
      fEqLocal[5] -= w * L * L / 12;
    }
    if (element.pointLoadLocalY) {
      const { p, aFromI } = element.pointLoadLocalY;
      const b = L - aFromI;
      if (aFromI >= 0 && b >= 0) {
        fEqLocal[1] += p * b ** 2 * (3 * aFromI + b) / L ** 3;
        fEqLocal[2] += p * aFromI * b ** 2 / L ** 2;
        fEqLocal[4] += p * aFromI ** 2 * (aFromI + 3 * b) / L ** 3;
        fEqLocal[5] -= p * aFromI ** 2 * b / L ** 2;
      }
    }

    const kGlobal = matMul(transpose(T), matMul(kLocal, T));
    const fEqGlobal = matVec(transpose(T), fEqLocal);
    const dofs = [
      iIndex * 3, iIndex * 3 + 1, iIndex * 3 + 2,
      jIndex * 3, jIndex * 3 + 1, jIndex * 3 + 2,
    ];

    for (let r = 0; r < 6; r++) {
      F[dofs[r]] += fEqGlobal[r];
      for (let col = 0; col < 6; col++) K[dofs[r]][dofs[col]] += kGlobal[r][col];
    }
    cache.push({ element, length: L, c, s, kLocal, T, fEqLocal, dofs });
  }

  const restrained = Array(totalDofs).fill(false);
  nodes.forEach((node, i) => {
    restrained[i * 3] = node.restraint.ux;
    restrained[i * 3 + 1] = node.restraint.uy;
    restrained[i * 3 + 2] = node.restraint.rz;
  });
  const free = restrained.map((fixed, i) => fixed ? -1 : i).filter((i) => i >= 0);

  if (free.length === 0) return empty("No unrestrained degrees of freedom.");
  const Kff = free.map((r) => free.map((c) => K[r][c]));
  const Ff = free.map((r) => F[r]);
  const uFree = solveLinearSystem(Kff, Ff);
  if (!uFree) {
    return empty("The stiffness matrix is singular or nearly singular: rigid-body instability detected.");
  }

  const U = Array(totalDofs).fill(0);
  free.forEach((dof, i) => { U[dof] = uFree[i]; });

  const R = Array(totalDofs).fill(0);
  for (let r = 0; r < totalDofs; r++) {
    if (!restrained[r]) continue;
    R[r] = K[r].reduce((sum, kij, col) => sum + kij * U[col], -F[r]);
  }

  const nodalDisplacements: Solve2DResult["nodalDisplacements"] = {};
  const supportReactions: Solve2DResult["supportReactions"] = {};
  nodes.forEach((node, i) => {
    nodalDisplacements[node.id] = { ux: U[i * 3], uy: U[i * 3 + 1], rz: U[i * 3 + 2] };
    if (node.restraint.ux || node.restraint.uy || node.restraint.rz) {
      supportReactions[node.id] = {
        rx: R[i * 3],
        ry: R[i * 3 + 1],
        mz: R[i * 3 + 2],
      };
    }
  });

  const elementsResult = cache.map(({ element, length: L, kLocal, T, fEqLocal, dofs }) => {
    const uLocal = matVec(T, dofs.map((dof) => U[dof]));
    const kuLocal = matVec(kLocal, uLocal);
    const localEndForces = kuLocal.map((value, i) => value - fEqLocal[i]);
    const stations: StationResult2D[] = [];
    const EI = element.eModulusPa * element.inertiaM4;
    const m0 = -localEndForces[2];
    const v0 = localEndForces[1];
    const vAtI = uLocal[1];
    const rotationAtI = uLocal[2];

    for (let step = 0; step <= 40; step++) {
      const x = L * step / 40;
      const w = element.udlLocalY ?? 0;
      let pointV = 0;
      let pointMoment = 0;
      let pointDeflection = 0;
      if (element.pointLoadLocalY && x >= element.pointLoadLocalY.aFromI) {
        pointV = element.pointLoadLocalY.p;
        pointMoment = element.pointLoadLocalY.p * (x - element.pointLoadLocalY.aFromI);
        pointDeflection = element.pointLoadLocalY.p * (x - element.pointLoadLocalY.aFromI) ** 3 / 6;
      }
      const shearV = localEndForces[1] + w * x + pointV;
      const momentM = m0 + v0 * x + w * x * x / 2 + pointMoment;
      const deflection =
        vAtI +
        rotationAtI * x +
        (m0 * x * x / 2 + v0 * x ** 3 / 6 + w * x ** 4 / 24 + pointDeflection) / EI;

      stations.push({
        xLocal: Number(x.toFixed(4)),
        axialN: Number(localEndForces[3].toFixed(2)),
        shearV: Number(shearV.toFixed(2)),
        momentM: Number(momentM.toFixed(2)),
        deflectionVLocal: deflection,
      });
    }

    return {
      elementId: element.id,
      lengthM: Number(L.toFixed(4)),
      localEndForces: localEndForces.map((value) => Number(value.toFixed(6))),
      stations,
    };
  });

  let sumFx = 0;
  let sumFy = 0;
  let sumMz = 0;
  const nodalLoadMap = new Map<string, NodalLoad2D[]>();
  nodalLoads.forEach((load) => nodalLoadMap.set(load.nodeId, [...(nodalLoadMap.get(load.nodeId) ?? []), load]));
  nodes.forEach((node, i) => {
    const loads = nodalLoadMap.get(node.id) ?? [];
    const fx = loads.reduce((sum, load) => sum + load.fx, 0) + R[i * 3];
    const fy = loads.reduce((sum, load) => sum + load.fy, 0) + R[i * 3 + 1];
    const mz = loads.reduce((sum, load) => sum + load.mz, 0) + R[i * 3 + 2];
    sumFx += fx;
    sumFy += fy;
    sumMz += mz + node.x * fy - node.y * fx;
  });

  for (const item of cache) {
    if (item.element.udlLocalY !== undefined) {
      const ni = nodes[nodeIndex.get(item.element.nodeI)!];
      const nj = nodes[nodeIndex.get(item.element.nodeJ)!];
      const totalW = item.element.udlLocalY * item.length;
      const fx = -totalW * item.s;
      const fy = totalW * item.c;
      const mx = (ni.x + nj.x) / 2;
      const my = (ni.y + nj.y) / 2;
      sumFx += fx;
      sumFy += fy;
      sumMz += mx * fy - my * fx;
    }
  }

  return {
    converged: true,
    nodalDisplacements,
    supportReactions,
    elements: elementsResult,
    equilibriumResidual: {
      sumFx: Number(sumFx.toExponential(3)),
      sumFy: Number(sumFy.toExponential(3)),
      sumMzAboutOrigin: Number(sumMz.toExponential(3)),
    },
  };
}
