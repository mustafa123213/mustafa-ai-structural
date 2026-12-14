import { useMemo, useState } from "react";
import { solve2DFrame } from "./engine/stiffness2d";
import type { Element2D, Node2D } from "./types/structural";

export default function App() {
  const [span, setSpan] = useState(6);
  const [load, setLoad] = useState(10000);

  const result = useMemo(() => {
    const nodes: Node2D[] = [
      { id: "A", x: 0, y: 0, restraint: { ux: true, uy: true, rz: false } },
      { id: "M", x: span / 2, y: 0, restraint: { ux: false, uy: false, rz: false } },
      { id: "B", x: span, y: 0, restraint: { ux: false, uy: true, rz: false } },
    ];
    const elements: Element2D[] = [
      { id: "AM", nodeI: "A", nodeJ: "M", eModulusPa: 200e9, areaM2: 0.01, inertiaM4: 1e-6 },
      { id: "MB", nodeI: "M", nodeJ: "B", eModulusPa: 200e9, areaM2: 0.01, inertiaM4: 1e-6 },
    ];
    return solve2DFrame(nodes, elements, [{ nodeId: "M", fx: 0, fy: -load, mz: 0 }]);
  }, [span, load]);

  return (
    <main style={{ maxWidth: 900, margin: "0 auto", padding: 24, fontFamily: "system-ui" }}>
      <h1>Mustafa AI Structural</h1>
      <p>2D Euler-Bernoulli frame analysis</p>
      <label>Span (m): <input type="number" value={span} min="1" onChange={(e) => setSpan(Number(e.target.value))} /></label>
      {" "}
      <label>Mid-span load (N): <input type="number" value={load} onChange={(e) => setLoad(Number(e.target.value))} /></label>
      <h2>{result.converged ? "Analysis converged" : "Analysis failed"}</h2>
      {result.errorMessage && <p role="alert">{result.errorMessage}</p>}
      {result.converged && (
        <>
          <pre>{JSON.stringify(result.supportReactions, null, 2)}</pre>
          <pre>{JSON.stringify(result.equilibriumResidual, null, 2)}</pre>
        </>
      )}
    </main>
  );
}
