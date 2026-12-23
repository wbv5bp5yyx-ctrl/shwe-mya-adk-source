/**
 * Public Apps Script editor entry point for the read-only packing preflight.
 * Logs only boolean readiness flags and the canonical dispatch origin/error.
 * Does not write to Sheets or send messages.
 */
function runPackingSetupDiagnostic() {
  const result = diagnosePackingSetup_();
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}
