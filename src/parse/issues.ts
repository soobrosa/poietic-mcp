/**
 * Mapping of CLI design issues to the MCP's model-facing issue shape.
 *
 * The CLI issue is already structured; unlike the old implementation this
 * module does not parse human stderr.
 */
import type { CliIssue } from "./result.js";

export interface IssueObject {
  id: string;
  type?: string;
  name?: string;
}

export interface Issue {
  identifier: string;
  severity: "error" | "warning";
  message: string;
  object?: IssueObject;
  hints: string[];
  relatedObjectIds: string[];
}

export function normalizeIssues(issues: CliIssue[]): Issue[] {
  return issues.map((issue) => {
    const object: IssueObject | undefined = issue.object
      ? {
          id: issue.object.id,
          ...(issue.object.type !== undefined ? { type: issue.object.type } : {}),
          ...(issue.object.name !== undefined ? { name: issue.object.name } : {}),
        }
      : undefined;

    return {
      identifier: issue.identifier,
      severity: issue.severity,
      message: issue.message,
      ...(object ? { object } : {}),
      hints: issue.hints ?? [],
      relatedObjectIds: issue.related_object_ids ?? [],
    };
  });
}
