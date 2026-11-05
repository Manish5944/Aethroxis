---
name: self-healing-loop
description: Autonomous self-healing test and verification loop for coding tasks. Enforces automated testing, compiler diagnostics inspection, surgical error correction, and re-verification.
---

# Self-Healing Engineering Loop

The Self-Healing Engineering Loop ensures that code changes are verified, diagnostics are resolved, and regressions are caught autonomously before presenting results to the user.

## The Self-Healing Cycle

1. **Implement Surgical Changes:**
   Write or edit the necessary code files adhering to repository rules.

2. **Automated Immediate Verification:**
   Immediately execute the corresponding test suite, typecheck, or lint gate using the terminal/shell tool (`pwsh` on Windows, `bash` on POSIX).
   - Unit tests: `pnpm vitest run <path/to/spec.ts>`
   - Typechecks: `pnpm --filter <pkg> exec tsc --build`
   - Quality gates: `pnpm run verify-*`

3. **Autonomous Diagnostic & Repair:**
   If the command fails (non-zero exit code or diagnostic errors):
   - **Inspect Logs:** Read the error line, file path, and diagnostic code.
   - **Formulate Fix:** Identify whether it is a type mismatch, missing reference, syntax error, or behavioral regression.
   - **Apply Surgical Edit:** Fix the affected file(s).
   - **Re-Verify:** Re-run the exact verification command.

4. **Iterate to Clean State:**
   Repeat the repair and re-verification steps until all tests and checks pass cleanly.
