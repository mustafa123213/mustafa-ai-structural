import { useEffect, useMemo, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { solve2DFrame } from "./engine/stiffness2d";
import type { Element2D, Node2D, Solve2DResult } from "./types/structural";

type LoadKind = "point" | "udl";
type ResultTab = "diagrams" | "members" | "stations";
type DiagramKind = "moment" | "shear" | "deflection";

interface ModelInputs {
  span: number;
  load: number;
  loadKind: LoadKind;
  pointRatio: number;
  eGpa: number;
  areaCm2: number;
  inertiaCm4: number;
}

const DEFAULT_INPUTS: ModelInputs = {
  span: 6,
  load: 10,
  loadKind: "point",
  pointRatio: 0.5,
  eGpa: 200,
  areaCm2: 100,
  inertiaCm4: 5000,
};

function readSavedModel(): ModelInputs {
  try {
    const saved = window.localStorage.getItem("mustafa-structural-model");
    if (!saved) return DEFAULT_INPUTS;
    const parsed = JSON.parse(saved) as Partial<ModelInputs>;
    const model = {
      ...DEFAULT_INPUTS,
      ...parsed,
      pointRatio: parsed.pointRatio ?? DEFAULT_INPUTS.pointRatio,
    };
    if (
      !Number.isFinite(model.span) ||
      !Number.isFinite(model.load) ||
      !Number.isFinite(model.eGpa) ||
      !Number.isFinite(model.areaCm2) ||
      !Number.isFinite(model.inertiaCm4) ||
      !Number.isFinite(model.pointRatio) ||
      (model.loadKind !== "point" && model.loadKind !== "udl")
    ) return DEFAULT_INPUTS;
    return model;
  } catch {
    return DEFAULT_INPUTS;
  }
}

function format(value: number, digits = 2): string {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  }).format(value);
}

function validate(model: ModelInputs): string | null {
  if (!Number.isFinite(model.span) || model.span < 0.1 || model.span > 1000) {
    return "أدخل بحرًا بين 0.1 و1000 متر.";
  }
  if (!Number.isFinite(model.load) || model.load <= 0) {
    return "قيمة الحمل يجب أن تكون أكبر من صفر.";
  }
  if (model.loadKind === "point" && (model.pointRatio < 0.05 || model.pointRatio > 0.95)) {
    return "موضع الحمل المركز يجب أن يكون بين 5% و95% من البحر.";
  }
  if (!Number.isFinite(model.eGpa) || model.eGpa <= 0 || model.eGpa > 1000) {
    return "أدخل معامل مرونة موجبًا وبحد أقصى 1000 جيجاباسكال.";
  }
  if (!Number.isFinite(model.areaCm2) || model.areaCm2 <= 0) {
    return "مساحة المقطع يجب أن تكون أكبر من صفر.";
  }
  if (!Number.isFinite(model.inertiaCm4) || model.inertiaCm4 <= 0) {
    return "عزم القصور يجب أن يكون أكبر من صفر.";
  }
  return null;
}

function useAnalysis(model: ModelInputs, error: string | null): Solve2DResult | null {
  return useMemo(() => {
    if (error) return null;
    const loadPosition = model.loadKind === "point"
      ? model.span * model.pointRatio
      : model.span / 2;
    const nodes: Node2D[] = [
      { id: "A", x: 0, y: 0, restraint: { ux: true, uy: true, rz: false } },
      { id: "C", x: loadPosition, y: 0, restraint: { ux: false, uy: false, rz: false } },
      { id: "B", x: model.span, y: 0, restraint: { ux: false, uy: true, rz: false } },
    ];
    const shared = {
      eModulusPa: model.eGpa * 1e9,
      areaM2: model.areaCm2 * 1e-4,
      inertiaM4: model.inertiaCm4 * 1e-8,
    };
    const distributedLoad = model.loadKind === "udl" ? -model.load * 1000 : undefined;
    const elements: Element2D[] = [
      { id: "AB-1", nodeI: "A", nodeJ: "C", ...shared, udlLocalY: distributedLoad },
      { id: "AB-2", nodeI: "C", nodeJ: "B", ...shared, udlLocalY: distributedLoad },
    ];
    const loads = model.loadKind === "point"
      ? [{ nodeId: "C", fx: 0, fy: -model.load * 1000, mz: 0 }]
      : [];
    return solve2DFrame(nodes, elements, loads);
  }, [model.span, model.load, model.loadKind, model.pointRatio, model.eGpa, model.areaCm2, model.inertiaCm4, error]);
}

function BeamDiagram({
  result,
  model,
}: {
  result: Solve2DResult | null;
  model: ModelInputs;
}) {
  const left = 110;
  const right = 990;
  const baseline = 126;
  const midpoint = (left + right) / 2;
  const loadX = left + (model.loadKind === "point" ? model.pointRatio : 0.5) * (right - left);
  let xOffset = 0;
  const samples = result?.elements.flatMap((element) => {
    const elementSamples = element.stations.map((station) => ({
      x: left + (xOffset + station.xLocal) / model.span * (right - left),
      v: station.deflectionVLocal,
    }));
    xOffset += element.lengthM;
    return elementSamples;
  }) ?? [];
  const maxDeflection = Math.max(0, ...samples.map((sample) => Math.abs(sample.v)));
  const deflectedPath = samples.map((sample, index) =>
    `${index === 0 ? "M" : "L"}${sample.x.toFixed(2)},${(
      baseline - (maxDeflection ? sample.v / maxDeflection * 28 : 0)
    ).toFixed(2)}`,
  ).join(" ");

  return (
    <svg className="beam-svg" viewBox="0 0 1100 260" role="img" aria-label="رسم تخطيطي للبحر والأحمال والمساند">
      <defs>
        <marker id="arrow-load" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto">
          <path d="M0,0 L8,4 L0,8 Z" fill="#fa7185" />
        </marker>
        <marker id="arrow-reaction" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto">
          <path d="M0,0 L8,4 L0,8 Z" fill="#52d6b2" />
        </marker>
        <marker id="arrow-dim" markerWidth="7" markerHeight="7" refX="3.5" refY="3.5" orient="auto-start-reverse">
          <path d="M0,0 L7,3.5 L0,7 Z" fill="#8291a7" />
        </marker>
      </defs>
      <line className="beam-line" x1={left} y1={baseline} x2={right} y2={baseline} />
      {result?.converged && maxDeflection > 0 && (
        <path className="beam-deflected" d={deflectedPath} />
      )}
      <circle className="beam-joint" cx={left} cy={baseline} r="5" />
      <circle className="beam-joint" cx={loadX} cy={baseline} r="5" />
      <circle className="beam-joint" cx={right} cy={baseline} r="5" />

      <path className="support-shape" d={`M${left} ${baseline + 7} l-20 30 h40 z`} />
      <line className="support-ground" x1={left - 27} y1={baseline + 39} x2={left + 27} y2={baseline + 39} />
      <path className="support-shape" d={`M${right} ${baseline + 7} l-20 27 h40 z`} />
      <circle className="support-roller" cx={right - 10} cy={baseline + 38} r="4" />
      <circle className="support-roller" cx={right + 10} cy={baseline + 38} r="4" />
      <line className="support-ground" x1={right - 27} y1={baseline + 45} x2={right + 27} y2={baseline + 45} />
      <text className="svg-node-label" x={left} y={baseline - 16} textAnchor="middle">A</text>
      <text className="svg-node-label" x={loadX} y={baseline - 16} textAnchor="middle">C</text>
      <text className="svg-node-label" x={right} y={baseline - 16} textAnchor="middle">B</text>

      {model.loadKind === "point" ? (
        <>
          <line className="load-arrow" x1={loadX} y1="26" x2={loadX} y2="91" markerEnd="url(#arrow-load)" />
          <text className="svg-load-label" x={loadX + 12} y="39">{format(model.load)} kN</text>
        </>
      ) : (
        <>
          <line className="udl-line" x1={left + 8} y1="55" x2={right - 8} y2="55" />
          {Array.from({ length: 13 }, (_, index) => {
            const x = left + 18 + index * ((right - left - 36) / 12);
            return <line key={index} className="load-arrow" x1={x} y1="60" x2={x} y2="98" markerEnd="url(#arrow-load)" />;
          })}
          <text className="svg-load-label" x={right - 8} y="39" textAnchor="end">
            {format(model.load)} kN/m
          </text>
        </>
      )}
      {result?.converged && (
        <>
          <line className="reaction-arrow" x1={left} y1="218" x2={left} y2="178" markerEnd="url(#arrow-reaction)" />
          <line className="reaction-arrow" x1={right} y1="218" x2={right} y2="178" markerEnd="url(#arrow-reaction)" />
          <text className="svg-reaction-label" x={left + 12} y="207">
            {format(result.supportReactions.A.ry / 1000)} kN
          </text>
          <text className="svg-reaction-label" x={right - 12} y="207" textAnchor="end">
            {format(result.supportReactions.B.ry / 1000)} kN
          </text>
        </>
      )}
      <line className="dimension-line" x1={left} y1="246" x2={right} y2="246"
        markerStart="url(#arrow-dim)" markerEnd="url(#arrow-dim)" />
      <text className="svg-dimension-label" x={midpoint} y="240" textAnchor="middle">
        {format(model.span)} m
      </text>
    </svg>
  );
}

function ResponseDiagram({
  result,
  span,
  kind,
}: {
  result: Solve2DResult;
  span: number;
  kind: DiagramKind;
}) {
  let offset = 0;
  const points = result.elements.flatMap((element) => {
    const elementPoints = element.stations.map((station) => {
      const value = kind === "moment"
        ? station.momentM / 1000
        : kind === "shear"
          ? station.shearV / 1000
          : station.deflectionVLocal * 1000;
      return { x: offset + station.xLocal, value };
    });
    offset += element.lengthM;
    return elementPoints;
  });
  const maxValue = Math.max(1e-9, ...points.map((point) => Math.abs(point.value)));
  const yMid = 108;
  const xStart = 44;
  const xEnd = 956;
  const yScale = 72 / maxValue;
  const line = points.map((point, index) => {
    const x = xStart + point.x / span * (xEnd - xStart);
    const y = yMid - point.value * yScale;
    return `${index === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(" ");
  const fill = `${line} L${xEnd},${yMid} L${xStart},${yMid} Z`;
  const label = kind === "moment" ? "العزم (kN·m)" : kind === "shear" ? "القص (kN)" : "الهبوط (mm)";
  const color = kind === "moment" ? "#55d6be" : kind === "shear" ? "#f5b85b" : "#b3a0ff";

  return (
    <div className="response-chart">
      <div className="chart-caption"><span>{label}</span><span>المقياس يتكيف تلقائيًا</span></div>
      <svg viewBox="0 0 1000 220" role="img" aria-label={`مخطط ${label}`}>
        <line x1={xStart} y1={yMid} x2={xEnd} y2={yMid} className="chart-axis" />
        <line x1={xStart} y1="22" x2={xStart} y2="194" className="chart-grid" />
        <line x1={xEnd} y1="22" x2={xEnd} y2="194" className="chart-grid" />
        <path d={fill} fill={color} fillOpacity=".14" />
        <path d={line} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        <text x={xStart} y="211" className="chart-axis-label">0 m</text>
        <text x={xEnd} y="211" textAnchor="end" className="chart-axis-label">{format(span)} m</text>
        <text x={xStart + 7} y="34" className="chart-axis-label">{format(maxValue, 3)}</text>
        <text x={xStart + 7} y="190" className="chart-axis-label">{format(-maxValue, 3)}</text>
      </svg>
    </div>
  );
}

function downloadCsv(result: Solve2DResult) {
  const rows = [
    ["العنصر", "المسافة من بداية العنصر (m)", "القص (N)", "العزم (N.m)", "الإزاحة (m)"],
    ...result.elements.flatMap((element) =>
      element.stations.map((station) => [
        element.elementId,
        station.xLocal,
        station.shearV,
        station.momentM,
        station.deflectionVLocal,
      ]),
    ),
  ];
  const csv = `\uFEFF${rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n")}`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "structural-analysis.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [inputs, setInputs] = useState<ModelInputs>(readSavedModel);
  const [storageNotice, setStorageNotice] = useState("يُحفظ نموذجك تلقائيًا على هذا الجهاز");
  const [activeTab, setActiveTab] = useState<ResultTab>("diagrams");
  const [diagramKind, setDiagramKind] = useState<DiagramKind>("moment");
  const validationError = validate(inputs);
  const result = useAnalysis(inputs, validationError);

  useEffect(() => {
    try {
      window.localStorage.setItem("mustafa-structural-model", JSON.stringify(inputs));
      setStorageNotice("تم حفظ النموذج على هذا الجهاز");
    } catch {
      setStorageNotice("تعذر الحفظ المحلي؛ يمكنك تنزيل النتائج كملف CSV");
    }
  }, [inputs]);

  const maxMoment = result?.elements.reduce(
    (max, element) => Math.max(max, ...element.stations.map((station) => Math.abs(station.momentM))),
    0,
  ) ?? 0;
  const maxShear = result?.elements.reduce(
    (max, element) => Math.max(max, ...element.stations.map((station) => Math.abs(station.shearV))),
    0,
  ) ?? 0;
  let stationOffset = 0;
  const deflectionStations = result?.elements.flatMap((element) => {
    const samples = element.stations.map((station) => ({
      x: stationOffset + station.xLocal,
      deflection: station.deflectionVLocal,
    }));
    stationOffset += element.lengthM;
    return samples;
  }) ?? [];
  const maximumDeflection = deflectionStations.reduce(
    (max, station) => Math.abs(station.deflection) > Math.abs(max.deflection) ? station : max,
    { x: 0, deflection: 0 },
  );
  const residual = result?.equilibriumResidual;

  function update<K extends keyof ModelInputs>(key: K, value: ModelInputs[K]) {
    setInputs((previous) => ({ ...previous, [key]: value }));
  }

  return (
    <main className="app-shell" dir="rtl">
      <header className="topbar">
        <a className="brand" href="#" aria-label="معمار - الصفحة الرئيسية">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 40 40"><path d="M7 30h26M10 28V12h20v16M15 12V8h10v4M15 18h10M15 23h10" /></svg>
          </span>
          <span><strong>مِعمار</strong><small>استوديو التحليل الإنشائي</small></span>
        </a>
        <div className="topbar-actions">
          <span className="save-status"><i />{storageNotice}</span>
          {result?.converged && (
            <button className="button button-outline" onClick={() => downloadCsv(result)}>
              <span aria-hidden="true">↓</span> تنزيل تقرير CSV
            </button>
          )}
        </div>
      </header>

      <section className="intro">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> مختبر التحليل الخطي ثنائي الأبعاد</div>
          <h1>حلّل نموذجك. <span>افهم سلوكه.</span></h1>
          <p>تحليل إطار بسيط بطريقة الجساءة المباشرة، مع مخططات القوى وردود الأفعال والهبوط.</p>
        </div>
        <div className="intro-tag"><span>01</span><span>كمرة بسيطة الارتكاز</span><span>•</span><span>تحليل مرن خطي</span></div>
      </section>

      <div className="workspace">
        <aside className="panel input-panel">
          <div className="panel-heading">
            <div className="section-icon">01</div>
            <div><h2>تعريف النموذج</h2><p>أدخل الأبعاد والخواص والأحمال</p></div>
          </div>

          <div className="form-section">
            <h3><span className="form-index">01</span> شكل الحمل</h3>
            <div className="segmented-control" role="group" aria-label="نوع الحمل">
              <button className={inputs.loadKind === "point" ? "selected" : ""} onClick={() => update("loadKind", "point")}>
                حمل مركز
              </button>
              <button className={inputs.loadKind === "udl" ? "selected" : ""} onClick={() => update("loadKind", "udl")}>
                حمل موزع
              </button>
            </div>
            <Field label={inputs.loadKind === "point" ? "قيمة الحمل" : "شدة الحمل"}
              suffix={inputs.loadKind === "point" ? "kN" : "kN/m"}
              value={inputs.load} min={0.01} step={0.5}
              onChange={(value) => update("load", value)} />
            <p className="field-hint">اتجاه الحمل إلى الأسفل، ومكانه قابل للتغيير على طول البحر.</p>
            {inputs.loadKind === "point" && (
              <label className="position-control">
                <span className="position-heading">
                  <span>موضع الحمل من الطرف الأيسر</span>
                  <strong dir="ltr">{format(inputs.pointRatio * 100, 0)}%</strong>
                </span>
                <input
                  aria-label="موضع الحمل كنسبة من البحر"
                  className="position-slider"
                  dir="ltr"
                  type="range"
                  min="0.05"
                  max="0.95"
                  step="0.01"
                  value={inputs.pointRatio}
                  onChange={(event) => update("pointRatio", Number(event.target.value))}
                  style={{ "--slider-progress": `${((inputs.pointRatio - 0.05) / 0.9) * 100}%` } as CSSProperties}
                />
                <span className="position-endpoints" dir="ltr"><span>5%</span><span>95%</span></span>
              </label>
            )}
          </div>

          <div className="form-section">
            <h3><span className="form-index">02</span> أبعاد الكمرة</h3>
            <Field label="طول البحر" suffix="m" value={inputs.span} min={0.1} step={0.5}
              onChange={(value) => update("span", value)} />
          </div>

          <div className="form-section">
            <h3><span className="form-index">03</span> خواص المقطع والمادة</h3>
            <Field label="معامل المرونة E" suffix="GPa" value={inputs.eGpa} min={0.01} step={1}
              onChange={(value) => update("eGpa", value)} />
            <Field label="مساحة المقطع A" suffix="cm²" value={inputs.areaCm2} min={0.01} step={1}
              onChange={(value) => update("areaCm2", value)} />
            <Field label="عزم القصور I" suffix="cm⁴" value={inputs.inertiaCm4} min={0.01} step={10}
              onChange={(value) => update("inertiaCm4", value)} />
            <div className="material-chip"><span className="material-dot" /> فولاذ إنشائي <span dir="ltr">E = {format(inputs.eGpa)} GPa</span></div>
          </div>

          <div className="support-note">
            <span className="support-note-icon">⌑</span>
            <div><strong>شروط الارتكاز</strong><p>مفصل عند A · بكرة عند B · دوران حر عند الطرفين</p></div>
          </div>
          {validationError && <p className="validation-message" role="alert">{validationError}</p>}
          <button className="reset-button" onClick={() => setInputs(DEFAULT_INPUTS)}>استعادة المثال الافتراضي</button>
          <p className="local-note">بيانات النموذج تُحفظ محليًا في متصفحك فقط.</p>
        </aside>

        <section className="results-column">
          <div className="panel model-panel">
            <div className="panel-heading model-heading">
              <div>
                <div className="panel-kicker">النموذج الهندسي</div>
                <h2>كمرة بسيطة الارتكاز</h2>
              </div>
              <span className={`analysis-pill ${result?.converged ? "is-ready" : "is-error"}`}>
                <i />{result?.converged ? "التحليل مكتمل" : validationError ?? result?.errorMessage ?? "تعذر الحل"}
              </span>
            </div>
            <BeamDiagram result={result} model={inputs} />
            <div className="beam-legend">
              <span><i className="legend-load" /> الحمل المطبق</span>
              <span><i className="legend-reaction" /> رد فعل المسند</span>
              <span><i className="legend-deflection" /> شكل التشوه (مكبّر)</span>
            </div>
          </div>

          {result?.converged && (
            <>
              <div className="metrics-grid">
                <Metric label="أقصى عزم انحناء" value={format(maxMoment / 1000)} unit="kN·m" accent="teal" detail="القيمة المطلقة على طول الكمرة" />
                <Metric label="أقصى قوة قص" value={format(maxShear / 1000)} unit="kN" accent="amber" detail="القيمة المطلقة على طول الكمرة" />
                <Metric label="أقصى هبوط" value={format(Math.abs(maximumDeflection.deflection) * 1000, 3)} unit="mm" accent="violet" detail={`عند x = ${format(maximumDeflection.x, 2)} m من A`} />
                <Metric label="رد فعل المسند الأيسر" value={format(result.supportReactions.A.ry / 1000)} unit="kN" accent="blue" detail={`المسند الأيمن: ${format(result.supportReactions.B.ry / 1000)} kN`} />
              </div>

              <section className="panel analysis-panel">
                <div className="analysis-header">
                  <div><div className="panel-kicker">مخرجات التحليل</div><h2>استجابة المنشأ</h2></div>
                  <div className="result-tabs" role="tablist" aria-label="عرض نتائج التحليل">
                    <TabButton selected={activeTab === "diagrams"} onClick={() => setActiveTab("diagrams")}>المخططات</TabButton>
                    <TabButton selected={activeTab === "members"} onClick={() => setActiveTab("members")}>القوى الطرفية</TabButton>
                    <TabButton selected={activeTab === "stations"} onClick={() => setActiveTab("stations")}>المحطات</TabButton>
                  </div>
                </div>

                {activeTab === "diagrams" && (
                  <>
                    <div className="diagram-switcher" role="group" aria-label="نوع المخطط">
                      <button className={diagramKind === "moment" ? "active" : ""} onClick={() => setDiagramKind("moment")}>العزم M</button>
                      <button className={diagramKind === "shear" ? "active" : ""} onClick={() => setDiagramKind("shear")}>القص V</button>
                      <button className={diagramKind === "deflection" ? "active" : ""} onClick={() => setDiagramKind("deflection")}>الهبوط Δ</button>
                    </div>
                    <ResponseDiagram result={result} span={inputs.span} kind={diagramKind} />
                  </>
                )}

                {activeTab === "members" && <MemberTable result={result} />}
                {activeTab === "stations" && <StationTable result={result} />}
              </section>

              <section className="equilibrium-panel">
                <span className="equilibrium-check">✓</span>
                <div className="equilibrium-copy"><strong>فحص الاتزان العام</strong><span>مجموع القوى والعزوم الخارجية مع ردود الأفعال</span></div>
                <div className="equilibrium-values">
                  <span>ΣFx <b>{format(residual?.sumFx ?? 0, 5)} N</b></span>
                  <span>ΣFy <b>{format(residual?.sumFy ?? 0, 5)} N</b></span>
                  <span>ΣM <b>{format(residual?.sumMzAboutOrigin ?? 0, 5)} N·m</b></span>
                </div>
              </section>
            </>
          )}

          <footer className="app-footer">
            <span>مِعمار <span className="footer-separator">/</span> محرك الجساءة المباشرة 2D</span>
            <span>النتائج للتحليل الأولي ويجب مراجعتها من مهندس إنشائي مؤهل.</span>
          </footer>
        </section>
      </div>
    </main>
  );
}

function Field({
  label,
  suffix,
  value,
  min,
  step,
  onChange,
}: {
  label: string;
  suffix: string;
  value: number;
  min: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="input-wrap" dir="ltr">
        <input type="number" value={Number.isFinite(value) ? value : ""} min={min} step={step}
          onChange={(event) => onChange(event.target.value === "" ? Number.NaN : Number(event.target.value))} />
        <span>{suffix}</span>
      </span>
    </label>
  );
}

function Metric({
  label,
  value,
  unit,
  accent,
  detail,
}: {
  label: string;
  value: string;
  unit: string;
  accent: string;
  detail: string;
}) {
  return (
    <article className={`metric-card metric-${accent}`}>
      <div className="metric-label"><i />{label}</div>
      <div className="metric-value" dir="ltr"><strong>{value}</strong><span>{unit}</span></div>
      <div className="metric-detail">{detail}</div>
    </article>
  );
}

function TabButton({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return <button role="tab" aria-selected={selected} className={selected ? "active" : ""} onClick={onClick}>{children}</button>;
}

function MemberTable({ result }: { result: Solve2DResult }) {
  return (
    <div className="table-scroll">
      <table>
        <thead><tr><th>العنصر</th><th>Nᵢ (kN)</th><th>Vᵢ (kN)</th><th>Mᵢ (kN·m)</th><th>Nⱼ (kN)</th><th>Vⱼ (kN)</th><th>Mⱼ (kN·m)</th></tr></thead>
        <tbody>{result.elements.map((element) => {
          const f = element.localEndForces;
          return <tr key={element.elementId}>
            <td><span className="table-id">{element.elementId}</span><small>{format(element.lengthM)} m</small></td>
            <td>{format(f[0] / 1000)}</td><td>{format(f[1] / 1000)}</td><td>{format(f[2] / 1000)}</td>
            <td>{format(f[3] / 1000)}</td><td>{format(f[4] / 1000)}</td><td>{format(f[5] / 1000)}</td>
          </tr>;
        })}</tbody>
      </table>
      <p className="table-footnote">القوى والعزوم المحلية عند نهايتي كل عنصر وفق اصطلاح إحداثيات العنصر.</p>
    </div>
  );
}

function StationTable({ result }: { result: Solve2DResult }) {
  return (
    <div className="table-scroll stations-scroll">
      <table>
        <thead><tr><th>العنصر</th><th>x من بداية العنصر (m)</th><th>القص (kN)</th><th>العزم (kN·m)</th><th>الهبوط (mm)</th></tr></thead>
        {result.elements.map((element) => (
          <tbody key={element.elementId}>
            {element.stations.filter((_, index) => index % 4 === 0 || index === element.stations.length - 1).map((station, index) => (
              <tr key={`${element.elementId}-${station.xLocal}-${index}`}>
                <td>{element.elementId}</td><td>{format(station.xLocal, 3)}</td>
                <td>{format(station.shearV / 1000, 3)}</td><td>{format(station.momentM / 1000, 3)}</td>
                <td>{format(station.deflectionVLocal * 1000, 4)}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      <p className="table-footnote">تعرض المحطات كل 0.1 من طول العنصر تقريبًا، مع تضمين النهايات.</p>
    </div>
  );
}
