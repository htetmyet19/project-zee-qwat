import { ApiError } from "@/lib/api";

export interface FacultyError {
  /** Key under `faculty.errors` in the messages files. */
  code: string;
  params: Record<string, string | number>;
  /** Field name (or student ID) -> error code. */
  fields: Record<string, string>;
}

function plain(code: string): FacultyError {
  return { code, params: {}, fields: {} };
}

export function readError(error: unknown): FacultyError {
  if (!(error instanceof ApiError)) {
    return plain("network");
  }
  const data = error.data as Partial<FacultyError> | null;
  if (data && typeof data === "object" && typeof data.code === "string") {
    return { code: data.code, params: data.params ?? {}, fields: data.fields ?? {} };
  }
  if (error.status === 401) {
    return plain("signed_out");
  }
  if (error.status === 403) {
    return plain("not_allowed");
  }
  return plain(error.status >= 500 ? "server" : "generic");
}
