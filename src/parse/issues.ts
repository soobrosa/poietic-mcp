/**
 * Parsers for `poietic validate` output (stderr).
 *
 * Success:  `Plane is valid.`  (exit 0)
 * Failure:  exit != 0 and stderr of the form
 *
 *   DESIGN ISSUES:
 *   [22] Stock (broken):
 *       error: Parameter 'nonexistent' is unknown or not connected
 *       error: Formula error: Unknown variable 'nonexistent'
 *   Error: Simulation planning failed: 1 objects with errors
 */

export interface DesignIssue {
  objectId: number;
  typeName: string;
  name: string;
  severity: "error" | "warning";
  message: string;
}

export interface ValidationResult {
  ok: boolean;
  issues: DesignIssue[];
  /** Verbatim trailing `Error: ...` line, when present. */
  summary: string | null;
}

const ISSUE_HEADER = /^\[(\d+)\]\s+(\S+)\s+\((.*)\):\s*$/;
const ISSUE_LINE = /^\s+(error|warning):\s+(.+)$/;
const SUMMARY_LINE = /^Error:\s+(.+)$/;
const VALID_LINE = /^Plane is valid\.\s*$/;

export function parseIssues(stderr: string): ValidationResult {
  const issues: DesignIssue[] = [];
  let summary: string | null = null;
  let current: Omit<DesignIssue, "severity" | "message"> | null = null;

  for (const line of stderr.split(/\r?\n/)) {
    const header = ISSUE_HEADER.exec(line);
    if (header) {
      current = {
        objectId: Number(header[1]),
        typeName: header[2],
        name: header[3],
      };
      continue;
    }
    const detail = ISSUE_LINE.exec(line);
    if (detail && current) {
      issues.push({
        ...current,
        severity: detail[1] as "error" | "warning",
        message: detail[2],
      });
      continue;
    }
    const sum = SUMMARY_LINE.exec(line);
    if (sum) {
      summary = sum[1];
    }
  }

  const ok = issues.length === 0 && VALID_LINE.test(stderr.trim().split(/\r?\n/)[0] ?? "");
  return { ok, issues, summary };
}
