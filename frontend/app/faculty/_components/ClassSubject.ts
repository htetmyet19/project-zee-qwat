import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { Classes } from "@/app/faculty/_lib/types";

import type { FieldSpec } from "./FacultyForm";

const SEPARATOR = "/";

/** One select of the class + subject pairs Admin allocated, so an invalid pair cannot be chosen. */
export function useClassSubjectField(): { field: FieldSpec; classField: FieldSpec } {
  const { t, className, name } = useFacultyFormat();
  const { data } = useFacultyQuery<Classes>("classes/");
  return {
    field: {
      name: "class_subject",
      label: t("form.classSubject"),
      type: "select",
      options: (data?.classes ?? []).flatMap((item) =>
        item.subjects.map((subject) => ({
          value: [item.id, subject.id].join(SEPARATOR),
          label: t("format.classSubject", { class: className(item), subject: name(subject.name) }),
        })),
      ),
    },
    classField: {
      name: "class_id",
      label: t("form.class"),
      type: "select",
      options: (data?.classes ?? []).map((item) => ({ value: item.id, label: className(item) })),
    },
  };
}

export function classSubjectValue(item: { class: { id: string }; subject: { id: string } }): string {
  return [item.class.id, item.subject.id].join(SEPARATOR);
}

/** Replaces `class_subject` with the two IDs the API expects. */
export function splitClassSubject<T extends Record<string, string | null>>(payload: T) {
  const { class_subject: pair, ...rest } = payload;
  const [class_id, subject_id] = (pair ?? "").split(SEPARATOR);
  return { ...rest, class_id, subject_id };
}
