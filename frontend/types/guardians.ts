// Guardians and their links to students: the shapes of /api/admin/guardians/
// and /api/admin/guardian-links/ (admin slice 5).

import type { PersonOption } from "@/types/api";

export type GuardianRelation = "mother" | "father" | "grandparent" | "guardian";

/** A student linked to a guardian, with that link's flags (a guardian row's `students`). */
export interface GuardianStudent {
  id: number;
  full_name: string;
  name_my: string;
  admission_no: string;
  is_active: boolean;
  relation: GuardianRelation;
  pays_fees: boolean;
  teachers_may_contact: boolean;
}

/**
 * `/api/admin/guardians/`. `phone` is always `09` + 7–9 digits; `name_my` and
 * `email` are `""` when blank. `user` (the parent login) and `students`
 * (by name, then admission number) are read-only.
 */
export interface Guardian {
  id: number;
  full_name: string;
  name_my: string;
  phone: string;
  email: string;
  user: PersonOption | null;
  students: GuardianStudent[];
}

/** A link row's guardian. */
export type GuardianDetail = Omit<Guardian, "students">;

/** One of the guardian's other linked students. */
export interface SiblingRef {
  id: number;
  full_name: string;
  name_my: string;
}

/** `/api/admin/guardian-links/`: one guardian of one student. */
export interface GuardianLink {
  id: number;
  student: number;
  guardian: number;
  relation: GuardianRelation;
  pays_fees: boolean;
  teachers_may_contact: boolean;
  guardian_detail: GuardianDetail;
  student_name: string;
  student_name_my: string;
  student_admission_no: string;
  /** The guardian's other linked students, by name. */
  other_students: SiblingRef[];
}

/** What a guardian's details form sends (create via `new_guardian`, or PATCH). */
export interface GuardianInput {
  full_name: string;
  name_my: string;
  phone: string;
  email: string;
}

/** The link's own fields: the only ones a PATCH changes. */
export interface LinkFlags {
  relation: GuardianRelation;
  pays_fees: boolean;
  teachers_may_contact: boolean;
}

/** POST `/api/admin/guardian-links/`: an existing guardian (`guardian`) or a new one (`new_guardian`). */
export type GuardianLinkCreate = LinkFlags & { student: number } & ({ guardian: number } | { new_guardian: GuardianInput });
