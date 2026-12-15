# ==============================================================================
# validate_seminr.R — Menghasilkan angka referensi presisi tinggi dari package `seminr`
# untuk validasi silang mesin TypeScript `src/engine/plsSem.ts` (Mode A, Mixed, ECSI).
# ==============================================================================

suppressPackageStartupMessages({
  library(seminr)
})

args_all <- commandArgs(trailingOnly = FALSE)
file_arg <- sub("--file=", "", args_all[grep("--file=", args_all)])
script_dir <- if (length(file_arg) > 0) dirname(normalizePath(file_arg)) else getwd()
data_dir <- file.path(dirname(script_dir), "public", "data")

df_sim  <- read.csv(file.path(data_dir, "sim_data_k2.csv"))
df_ecsi <- read.csv(file.path(data_dir, "ecsi_mobi.csv"))

sm_sim <- relationships(
  paths(from = c("X1", "X2"), to = "M"),
  paths(from = c("X1", "M"),  to = "Y")
)

# 1. Simulasi Full Mode A
mm_sim_A <- constructs(
  composite("X1", c("x1_1", "x1_2", "x1_3"), weights = mode_A),
  composite("X2", c("x2_1", "x2_2", "x2_3"), weights = mode_A),
  composite("M",  c("m_1",  "m_2",  "m_3"),  weights = mode_A),
  composite("Y",  c("y_1",  "y_2",  "y_3"),  weights = mode_A)
)
res_sim_A <- estimate_pls(df_sim, mm_sim_A, sm_sim, inner_weights = path_weighting)

# 2. Simulasi Mixed Mode (X1 = Mode B, lainnya Mode A)
mm_sim_M <- constructs(
  composite("X1", c("x1_1", "x1_2", "x1_3"), weights = mode_B),
  composite("X2", c("x2_1", "x2_2", "x2_3"), weights = mode_A),
  composite("M",  c("m_1",  "m_2",  "m_3"),  weights = mode_A),
  composite("Y",  c("y_1",  "y_2",  "y_3"),  weights = mode_A)
)
res_sim_M <- estimate_pls(df_sim, mm_sim_M, sm_sim, inner_weights = path_weighting)

# 3. ECSI mobi (7 Konstruk Mode A)
mm_ecsi <- constructs(
  composite("IMAG",  multi_items("IMAG",  1:5), weights = mode_A),
  composite("CUEX",  multi_items("CUEX",  1:3), weights = mode_A),
  composite("PERQ",  multi_items("PERQ",  1:7), weights = mode_A),
  composite("PERV",  multi_items("PERV",  1:2), weights = mode_A),
  composite("CUSA",  multi_items("CUSA",  1:3), weights = mode_A),
  composite("CUSCO", single_item("CUSCO")),
  composite("CUSL",  multi_items("CUSL",  1:3), weights = mode_A)
)
sm_ecsi <- relationships(
  paths(from = "IMAG",  to = c("CUEX", "CUSA", "CUSL")),
  paths(from = "CUEX",  to = c("PERQ", "PERV", "CUSA")),
  paths(from = "PERQ",  to = c("PERV", "CUSA")),
  paths(from = "PERV",  to = "CUSA"),
  paths(from = "CUSA",  to = c("CUSCO", "CUSL")),
  paths(from = "CUSCO", to = "CUSL")
)
res_ecsi <- estimate_pls(df_ecsi, mm_ecsi, sm_ecsi, inner_weights = path_weighting)

print_named <- function(title, vec) {
  cat(title, "\n")
  for (nm in names(vec)) {
    cat(sprintf("  %s = %.10f\n", nm, vec[[nm]]))
  }
}

cat("=== SIMULASI MODE A ===\n")
print_named("Paths", c(
  "X1->M" = res_sim_A$path_coef["X1", "M"],
  "X2->M" = res_sim_A$path_coef["X2", "M"],
  "X1->Y" = res_sim_A$path_coef["X1", "Y"],
  "M->Y"  = res_sim_A$path_coef["M",  "Y"]
))
print_named("R2", res_sim_A$rSquared[1, c("M", "Y")])
print_named("Loadings_X1", res_sim_A$outer_loadings[c("x1_1", "x1_2", "x1_3"), "X1"])

cat("\n=== SIMULASI MIXED MODE (X1=B) ===\n")
print_named("Paths", c(
  "X1->M" = res_sim_M$path_coef["X1", "M"],
  "X2->M" = res_sim_M$path_coef["X2", "M"],
  "X1->Y" = res_sim_M$path_coef["X1", "Y"],
  "M->Y"  = res_sim_M$path_coef["M",  "Y"]
))
print_named("R2", res_sim_M$rSquared[1, c("M", "Y")])
print_named("Weights_X1", res_sim_M$outer_weights[c("x1_1", "x1_2", "x1_3"), "X1"])

cat("\n=== ECSI MOBI MODE A ===\n")
print_named("Paths", c(
  "IMAG->CUEX"  = res_ecsi$path_coef["IMAG",  "CUEX"],
  "IMAG->CUSA"  = res_ecsi$path_coef["IMAG",  "CUSA"],
  "IMAG->CUSL"  = res_ecsi$path_coef["IMAG",  "CUSL"],
  "CUEX->PERQ"  = res_ecsi$path_coef["CUEX",  "PERQ"],
  "CUEX->PERV"  = res_ecsi$path_coef["CUEX",  "PERV"],
  "CUEX->CUSA"  = res_ecsi$path_coef["CUEX",  "CUSA"],
  "PERQ->PERV"  = res_ecsi$path_coef["PERQ",  "PERV"],
  "PERQ->CUSA"  = res_ecsi$path_coef["PERQ",  "CUSA"],
  "PERV->CUSA"  = res_ecsi$path_coef["PERV",  "CUSA"],
  "CUSA->CUSCO" = res_ecsi$path_coef["CUSA",  "CUSCO"],
  "CUSA->CUSL"  = res_ecsi$path_coef["CUSA",  "CUSL"],
  "CUSCO->CUSL" = res_ecsi$path_coef["CUSCO", "CUSL"]
))
print_named("R2", res_ecsi$rSquared[1, c("CUEX", "PERQ", "PERV", "CUSA", "CUSCO", "CUSL")])
