CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name_ar TEXT,
  name_en TEXT,
  client TEXT,
  consultant TEXT,
  contractor TEXT,
  location TEXT,
  structure_type TEXT,
  design_code TEXT,
  unit_system TEXT NOT NULL DEFAULT 'SI',
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS structural_models (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id),
  name TEXT NOT NULL,
  version_no INTEGER NOT NULL DEFAULT 1,
  is_locked BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nodes (
  id UUID PRIMARY KEY,
  model_id UUID NOT NULL REFERENCES structural_models(id),
  label TEXT NOT NULL,
  x DOUBLE PRECISION NOT NULL,
  y DOUBLE PRECISION NOT NULL,
  z DOUBLE PRECISION NOT NULL DEFAULT 0,
  fix_ux BOOLEAN NOT NULL DEFAULT false,
  fix_uy BOOLEAN NOT NULL DEFAULT false,
  fix_uz BOOLEAN NOT NULL DEFAULT false,
  fix_rx BOOLEAN NOT NULL DEFAULT false,
  fix_ry BOOLEAN NOT NULL DEFAULT false,
  fix_rz BOOLEAN NOT NULL DEFAULT false,
  spring_kx DOUBLE PRECISION,
  spring_ky DOUBLE PRECISION,
  spring_kz DOUBLE PRECISION,
  disp_ux DOUBLE PRECISION,
  disp_uy DOUBLE PRECISION,
  disp_rz DOUBLE PRECISION
);

CREATE TABLE IF NOT EXISTS materials (
  id UUID PRIMARY KEY,
  model_id UUID NOT NULL REFERENCES structural_models(id),
  code TEXT NOT NULL,
  name TEXT,
  kind TEXT,
  fc_mpa DOUBLE PRECISION,
  fy_mpa DOUBLE PRECISION,
  e_mpa DOUBLE PRECISION,
  nu DOUBLE PRECISION,
  density_kg_m3 DOUBLE PRECISION
);

CREATE TABLE IF NOT EXISTS sections (
  id UUID PRIMARY KEY,
  model_id UUID NOT NULL REFERENCES structural_models(id),
  code TEXT NOT NULL,
  name TEXT,
  shape_type TEXT,
  area_m2 DOUBLE PRECISION,
  iz_m4 DOUBLE PRECISION,
  iy_m4 DOUBLE PRECISION,
  j_m4 DOUBLE PRECISION,
  width_m DOUBLE PRECISION,
  depth_m DOUBLE PRECISION,
  thickness_m DOUBLE PRECISION
);

CREATE TABLE IF NOT EXISTS elements (
  id UUID PRIMARY KEY,
  model_id UUID NOT NULL REFERENCES structural_models(id),
  label TEXT NOT NULL,
  kind TEXT NOT NULL,
  node_i UUID NOT NULL REFERENCES nodes(id),
  node_j UUID NOT NULL REFERENCES nodes(id),
  material_id UUID REFERENCES materials(id),
  section_id UUID REFERENCES sections(id),
  release_start_m DOUBLE PRECISION,
  release_end_m DOUBLE PRECISION,
  roll_angle_deg DOUBLE PRECISION
);

CREATE TABLE IF NOT EXISTS load_cases (
  id UUID PRIMARY KEY,
  model_id UUID NOT NULL REFERENCES structural_models(id),
  code TEXT NOT NULL,
  name TEXT,
  load_type TEXT,
  self_weight_factor DOUBLE PRECISION DEFAULT 0
);

CREATE TABLE IF NOT EXISTS member_loads (
  id UUID PRIMARY KEY,
  load_case_id UUID NOT NULL REFERENCES load_cases(id),
  element_id UUID NOT NULL REFERENCES elements(id),
  load_type TEXT NOT NULL,
  coord_system TEXT NOT NULL,
  w_start DOUBLE PRECISION,
  w_end DOUBLE PRECISION,
  point_force DOUBLE PRECISION,
  point_moment DOUBLE PRECISION,
  x_start_m DOUBLE PRECISION,
  x_end_m DOUBLE PRECISION,
  delta_temp DOUBLE PRECISION
);

CREATE TABLE IF NOT EXISTS load_combinations (
  id UUID PRIMARY KEY,
  model_id UUID NOT NULL REFERENCES structural_models(id),
  name TEXT NOT NULL,
  limit_state TEXT,
  factors_json JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS analysis_runs (
  id UUID PRIMARY KEY,
  model_id UUID NOT NULL REFERENCES structural_models(id),
  combination_id UUID REFERENCES load_combinations(id),
  status TEXT NOT NULL,
  max_eq_residual DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS design_checks (
  id UUID PRIMARY KEY,
  run_id UUID NOT NULL REFERENCES analysis_runs(id),
  element_id UUID NOT NULL REFERENCES elements(id),
  check_type TEXT NOT NULL,
  demand_capacity_ratio DOUBLE PRECISION,
  status TEXT,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY,
  project_id UUID REFERENCES projects(id),
  model_id UUID REFERENCES structural_models(id),
  actor TEXT,
  role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  old_value_json JSONB,
  new_value_json JSONB,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
