from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from typing import Literal
import math
import uuid

app = FastAPI(title="Mustafa AI Structural API", version="1.0.0")

projects: dict[str, dict] = {}
models: dict[str, dict] = {}


class ProjectCreate(BaseModel):
    code: str
    name_ar: str | None = None
    name_en: str | None = None
    client: str | None = None
    consultant: str | None = None
    contractor: str | None = None
    location: str | None = None
    structure_type: str | None = None
    design_code: str | None = None
    unit_system: str = "SI"
    status: str = "draft"


class NodeCreate(BaseModel):
    label: str
    x: float
    y: float
    z: float = 0
    fix_ux: bool = False
    fix_uy: bool = False
    fix_uz: bool = False
    fix_rx: bool = False
    fix_ry: bool = False
    fix_rz: bool = False
    disp_ux: float = 0
    disp_uy: float = 0
    disp_rz: float = 0


class ElementCreate(BaseModel):
    label: str
    kind: Literal["frame", "truss"] = "frame"
    node_i: str
    node_j: str
    e_mpa: float = Field(gt=0)
    area_m2: float = Field(gt=0)
    iz_m4: float = Field(gt=0)
    udl_local_y: float | None = None


class LoadCreate(BaseModel):
    node_id: str
    fx: float = 0
    fy: float = 0
    mz: float = 0


class AnalyzeRequest(BaseModel):
    loads: list[LoadCreate] = []


class CombinationCreate(BaseModel):
    name: str
    limit_state: str = "ultimate"
    factors: dict[str, float] = Field(default_factory=dict)


@app.get("/api/v1/health")
def health():
    return {"status": "ok"}


@app.get("/api/v1/projects")
def list_projects():
    return list(projects.values())


@app.post("/api/v1/projects", status_code=201)
def create_project(payload: ProjectCreate):
    if payload.code in {item["code"] for item in projects.values()}:
        raise HTTPException(status_code=409, detail="Project code already exists")
    project_id = str(uuid.uuid4())
    project = {"id": project_id, **payload.model_dump()}
    projects[project_id] = project
    return project


@app.get("/api/v1/projects/{project_id}")
def get_project(project_id: str):
    project = projects.get(project_id)
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


@app.post("/api/v1/models/{model_id}/nodes", status_code=201)
def create_node(model_id: str, payload: NodeCreate):
    model = models.setdefault(model_id, {"id": model_id, "nodes": [], "elements": [], "loads": []})
    node_id = str(uuid.uuid4())
    node = {"id": node_id, **payload.model_dump()}
    model["nodes"].append(node)
    return node


@app.post("/api/v1/models/{model_id}/elements", status_code=201)
def create_element(model_id: str, payload: ElementCreate):
    model = models.setdefault(model_id, {"id": model_id, "nodes": [], "elements": [], "loads": []})
    node_ids = {node["id"] for node in model["nodes"]}
    if payload.node_i not in node_ids or payload.node_j not in node_ids:
        raise HTTPException(status_code=400, detail="Element references an unknown node")
    element_id = str(uuid.uuid4())
    element = {"id": element_id, **payload.model_dump()}
    model["elements"].append(element)
    return element


@app.post("/api/v1/models/{model_id}/loads", status_code=201)
def create_load(model_id: str, payload: LoadCreate):
    model = models.setdefault(model_id, {"id": model_id, "nodes": [], "elements": [], "loads": []})
    node_ids = {node["id"] for node in model["nodes"]}
    if payload.node_id not in node_ids:
        raise HTTPException(status_code=400, detail="Load references an unknown node")
    load_id = str(uuid.uuid4())
    load = {"id": load_id, **payload.model_dump()}
    model["loads"].append(load)
    return load


@app.post("/api/v1/models/{model_id}/combinations", status_code=201)
def create_combination(model_id: str, payload: CombinationCreate):
    model = models.setdefault(model_id, {"id": model_id, "nodes": [], "elements": [], "loads": []})
    combination_id = str(uuid.uuid4())
    combination = {"id": combination_id, "name": payload.name,
                   "limit_state": payload.limit_state, "factors_json": payload.factors}
    model.setdefault("combinations", []).append(combination)
    return combination


@app.get("/api/v1/models/{model_id}/audit")
def get_model_audit(model_id: str):
    model = models.get(model_id)
    if model is None:
        raise HTTPException(status_code=404, detail="Model not found")
    return []


@app.post("/api/v1/models/{model_id}/snapshots", status_code=201)
def create_snapshot(model_id: str):
    model = models.get(model_id)
    if model is None:
        raise HTTPException(status_code=404, detail="Model not found")
    return {"id": str(uuid.uuid4()), "model_id": model_id, "data": model}


@app.post("/api/v1/models/{model_id}/analyze")
def analyze_model(model_id: str, payload: AnalyzeRequest):
    model = models.get(model_id)
    if model is None:
        raise HTTPException(status_code=404, detail="Model not found")

    e_factor = 1_000_000
    nodes = []
    for node in model["nodes"]:
        nodes.append({
            "id": node["id"],
            "x": node["x"],
            "y": node["y"],
            "restraint": {
                "ux": node["fix_ux"],
                "uy": node["fix_uy"],
                "rz": node["fix_rz"],
            },
        })

    elements = []
    for element in model["elements"]:
        elements.append({
            "id": element["id"],
            "nodeI": element["node_i"],
            "nodeJ": element["node_j"],
            "eModulusPa": element["e_mpa"] * e_factor,
            "areaM2": element["area_m2"],
            "inertiaM4": element["iz_m4"],
            "udlLocalY": element["udl_local_y"],
        })

    loads = payload.loads
    if not loads:
        loads = [
            LoadCreate(
                node_id=load["node_id"],
                fx=load["fx"],
                fy=load["fy"],
                mz=load["mz"],
            )
            for load in model["loads"]
        ]

    node_index = {node["id"]: i for i, node in enumerate(nodes)}
    total_dofs = len(nodes) * 3
    stiffness = [[0.0] * total_dofs for _ in range(total_dofs)]
    force = [0.0] * total_dofs
    element_cache = []

    for load in loads:
        i = node_index.get(load.node_id)
        if i is not None:
            force[i * 3] += load.fx
            force[i * 3 + 1] += load.fy
            force[i * 3 + 2] += load.mz

    for element in elements:
        i = node_index.get(element["nodeI"])
        j = node_index.get(element["nodeJ"])
        if i is None or j is None:
            raise HTTPException(status_code=400, detail="Element references an unknown node")
        ni, nj = nodes[i], nodes[j]
        dx = nj["x"] - ni["x"]
        dy = nj["y"] - ni["y"]
        length = math.hypot(dx, dy)
        if length < 1e-9:
            raise HTTPException(status_code=400, detail="Element length is zero")
        c, s = dx / length, dy / length
        ea = element["eModulusPa"] * element["areaM2"] / length
        ei = element["eModulusPa"] * element["inertiaM4"]
        k22 = 12 * ei / length**3
        k23 = 6 * ei / length**2
        k33 = 4 * ei / length
        k36 = 2 * ei / length
        local = [
            [ea, 0, 0, -ea, 0, 0],
            [0, k22, k23, 0, -k22, k23],
            [0, k23, k33, 0, -k23, k36],
            [-ea, 0, 0, ea, 0, 0],
            [0, -k22, -k23, 0, k22, -k23],
            [0, k23, k36, 0, -k23, k33],
        ]
        transform = [
            [c, s, 0, 0, 0, 0],
            [-s, c, 0, 0, 0, 0],
            [0, 0, 1, 0, 0, 0],
            [0, 0, 0, c, s, 0],
            [0, 0, 0, -s, c, 0],
            [0, 0, 0, 0, 0, 1],
        ]
        eq = [0.0] * 6
        udl = element["udlLocalY"]
        if udl is not None:
            eq[1] += udl * length / 2
            eq[2] += udl * length**2 / 12
            eq[4] += udl * length / 2
            eq[5] -= udl * length**2 / 12
        tt = [list(row) for row in zip(*transform)]
        kt = [[sum(local[r][k] * transform[k][c] for k in range(6))
               for c in range(6)] for r in range(6)]
        k_global = [[sum(tt[r][k] * kt[k][c] for k in range(6))
                     for c in range(6)] for r in range(6)]
        f_global = [sum(tt[r][q] * eq[q] for q in range(6)) for r in range(6)]
        dofs = [i * 3, i * 3 + 1, i * 3 + 2, j * 3, j * 3 + 1, j * 3 + 2]
        for r in range(6):
            force[dofs[r]] += f_global[r]
            for col in range(6):
                stiffness[dofs[r]][dofs[col]] += k_global[r][col]
        element_cache.append((element, length, dofs, local, transform, eq))

    restrained = [False] * total_dofs
    for i, node in enumerate(nodes):
        restrained[i * 3] = node["restraint"]["ux"]
        restrained[i * 3 + 1] = node["restraint"]["uy"]
        restrained[i * 3 + 2] = node["restraint"]["rz"]
    free = [dof for dof in range(total_dofs) if not restrained[dof]]
    if not free:
        raise HTTPException(status_code=422, detail="No unrestrained degrees of freedom")

    augmented = [
        [stiffness[r][c] for c in free] + [force[r]]
        for r in free
    ]
    n = len(free)
    for col in range(n):
        pivot_row = max(range(col, n), key=lambda row: abs(augmented[row][col]))
        if abs(augmented[pivot_row][col]) < 1e-10:
            raise HTTPException(status_code=422, detail="Stiffness matrix is singular or nearly singular")
        augmented[col], augmented[pivot_row] = augmented[pivot_row], augmented[col]
        pivot = augmented[col][col]
        for j in range(col, n + 1):
            augmented[col][j] /= pivot
        for row in range(n):
            if row == col:
                continue
            factor = augmented[row][col]
            for j in range(col, n + 1):
                augmented[row][j] -= factor * augmented[col][j]
    u = [0.0] * total_dofs
    for i, dof in enumerate(free):
        u[dof] = augmented[i][-1]

    reaction = [0.0] * total_dofs
    for r in range(total_dofs):
        if restrained[r]:
            reaction[r] = sum(stiffness[r][c] * u[c] for c in range(total_dofs)) - force[r]

    displacements = {}
    reactions = {}
    for i, node in enumerate(nodes):
        displacements[node["id"]] = {
            "ux": u[i * 3],
            "uy": u[i * 3 + 1],
            "rz": u[i * 3 + 2],
        }
        if any(node["restraint"].values()):
            reactions[node["id"]] = {
                "rx": reaction[i * 3],
                "ry": reaction[i * 3 + 1],
                "mz": reaction[i * 3 + 2],
            }

    member_results = []
    for element, length, dofs, local, transform, eq in element_cache:
        u_global = [u[dof] for dof in dofs]
        u_local = [sum(transform[r][c] * u_global[c] for c in range(6)) for r in range(6)]
        ku_local = [sum(local[r][c] * u_local[c] for c in range(6)) for r in range(6)]
        end_forces = [ku_local[r] - eq[r] for r in range(6)]
        member_results.append({
            "elementId": element["id"],
            "lengthM": length,
            "localEndForces": end_forces,
        })

    sum_fx = sum(reaction[i * 3] for i in range(len(nodes)))
    sum_fy = sum(reaction[i * 3 + 1] for i in range(len(nodes)))
    sum_mz = 0.0
    for i, node in enumerate(nodes):
        load_fx = sum(load.fx for load in loads if load.node_id == node["id"])
        load_fy = sum(load.fy for load in loads if load.node_id == node["id"])
        load_mz = sum(load.mz for load in loads if load.node_id == node["id"])
        fx = load_fx + reaction[i * 3]
        fy = load_fy + reaction[i * 3 + 1]
        sum_fx += load_fx
        sum_fy += load_fy
        sum_mz += load_mz + reaction[i * 3 + 2] + node["x"] * fy - node["y"] * fx

    return {
        "converged": True,
        "nodalDisplacements": displacements,
        "supportReactions": reactions,
        "elements": member_results,
        "equilibriumResidual": {
            "sumFx": sum_fx,
            "sumFy": sum_fy,
            "sumMzAboutOrigin": sum_mz,
        },
    }
