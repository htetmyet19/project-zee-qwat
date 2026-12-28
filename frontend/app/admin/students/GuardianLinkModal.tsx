"use client";

// Add a guardian to a student, or edit that link. Adding opens on "Find an
// existing guardian" (a sibling's parent is reused, so duplicates are rare);
// "Add a new guardian" switches to the guardian's own fields, and warns when
// the phone is already recorded. Both modes, and editing, share the relation
// and the two flags. Its opener remounts it (React `key`) each time it opens.

import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { type Resolver, useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { FormAlert, placeServerErrors } from "@/components/academics/form-errors";
import { nativeSelectClassName } from "@/components/academics/YearSelect";
import { EmptyState } from "@/components/EmptyState";
import { Loading } from "@/components/Loading";
import { Modal } from "@/components/Modal";
import { SearchBar } from "@/components/SearchBar";
import { ToneBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { localName } from "@/lib/academic-helpers";
import { ApiError } from "@/lib/api";
import {
  currentPayer,
  type GuardianFormInput,
  type GuardianFormValues,
  guardianSchema,
  linkErrorToFieldErrors,
  linkFlagsSchema,
  matchingPhone,
  RELATIONS,
} from "@/lib/guardian-form";
import { normalizePhone } from "@/lib/mm-phone";
import { useCreateGuardianLink, useGuardians, useUpdateGuardianLink } from "@/services/guardians";
import type { Student } from "@/types/api";
import type { Guardian, GuardianLink, GuardianLinkCreate, GuardianRelation, LinkFlags } from "@/types/guardians";

import { GUARDIAN_FIELDS, GuardianFields } from "./GuardianFormModal";
import { useGuardianText } from "./guardian-text";

/** People's names by the display rule, joined the way the UI language lists them. */
export function nameList(people: { full_name: string; name_my: string }[], locale: string): string {
  return people.map((person) => localName(person.full_name, person.name_my, locale)).join(locale === "my" ? "၊ " : ", ");
}

type Mode = "existing" | "new";

interface LinkFormInput extends GuardianFormInput {
  /** The chosen existing guardian's id. */
  guardian: number | null;
  relation: GuardianRelation | "";
  pays_fees: boolean;
  teachers_may_contact: boolean;
}

type LinkFormValues = LinkFlags & Partial<GuardianFormValues> & { guardian?: number };

const FLAG_FIELDS = ["relation", "pays_fees", "teachers_may_contact"] as const;

// Each mode checks only what it sends: editing the flags, choosing a guardian, or a new guardian's fields.
const SCHEMAS = {
  edit: linkFlagsSchema,
  existing: linkFlagsSchema.extend({ guardian: z.number("chooseGuardian") }),
  new: linkFlagsSchema.extend(guardianSchema.shape),
};

const FORM_FIELDS = {
  edit: FLAG_FIELDS,
  existing: [...FLAG_FIELDS, "guardian"],
  new: [...FLAG_FIELDS, ...GUARDIAN_FIELDS],
} as const;

/**
 * A link save's error with the new guardian's nested field errors lifted to
 * top-level fields, so `placeServerErrors` (which skips nested objects) puts
 * them on the form's own inputs. Anything else passes through as it is.
 */
function liftNestedErrors(error: unknown): unknown {
  if (!(error instanceof ApiError)) return error;
  const { form, fields } = linkErrorToFieldErrors(error);
  return new ApiError(error.status, form === undefined ? fields : { detail: form, ...fields });
}

export interface GuardianLinkModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  student: Pick<Student, "id" | "full_name" | "name_my">;
  /** The student's links now, for the fee payer. */
  links: GuardianLink[];
  /** The link to edit; leave out to add a guardian. */
  link?: GuardianLink;
}

export function GuardianLinkModal({ open, onOpenChange, student, links, link }: GuardianLinkModalProps) {
  const t = useTranslations("admin.guardians");
  const tAcademics = useTranslations("admin.academics");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const text = useGuardianText();
  const create = useCreateGuardianLink();
  const update = useUpdateGuardianLink();
  const pending = create.isPending || update.isPending;
  // Set synchronously on submit: a disabled button is one render late, so a quick double press would send twice.
  const inFlight = useRef(false);

  const [mode, setMode] = useState<Mode>("existing");
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<Guardian | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const formId = useId();
  const relationId = useId();
  const payerId = useId();
  const contactId = useId();

  const schemaKey = link ? "edit" : mode;
  const form = useForm<LinkFormInput, unknown, LinkFormValues>({
    resolver: zodResolver(SCHEMAS[schemaKey]) as unknown as Resolver<LinkFormInput, unknown, LinkFormValues>,
    defaultValues: {
      guardian: null,
      full_name: "",
      name_my: "",
      phone: "",
      email: "",
      relation: link?.relation ?? "",
      pays_fees: link ? link.pays_fees : !currentPayer(links),
      teachers_may_contact: link?.teachers_may_contact ?? false,
    },
  });
  const {
    register,
    control,
    formState: { errors },
  } = form;
  const paysFees = useWatch({ control, name: "pays_fees" });
  const phone = useWatch({ control, name: "phone" });

  const searchText = search.trim();
  const results = useGuardians({ search: searchText }, !link && mode === "existing" && searchText !== "");
  const normalized = normalizePhone(phone ?? "");
  const samePhone = useGuardians({ search: normalized ?? "" }, !link && mode === "new" && normalized !== null);
  const matches = normalized !== null && samePhone.data ? matchingPhone(samePhone.data.results, normalized) : [];

  const replaced = paysFees ? currentPayer(links, link?.id) : undefined;
  const isLinked = (guardian: Guardian) => guardian.students.some((s) => s.id === student.id);

  function fieldError(message: string | undefined): string | undefined {
    return message ? text(message) : undefined;
  }

  function switchMode(next: Mode) {
    setMode(next);
    setFormError(null);
    form.clearErrors();
  }

  function choose(guardian: Guardian | null) {
    setChosen(guardian);
    form.setValue("guardian", guardian?.id ?? null);
    form.clearErrors("guardian");
  }

  async function onSubmit(values: LinkFormValues) {
    if (inFlight.current) return;
    inFlight.current = true;
    setFormError(null);
    const flags: LinkFlags = {
      relation: values.relation,
      pays_fees: values.pays_fees,
      teachers_may_contact: values.teachers_may_contact,
    };
    try {
      if (link) {
        await update.mutateAsync({ id: link.id, data: flags });
      } else {
        const body: GuardianLinkCreate =
          mode === "existing"
            ? { student: student.id, guardian: values.guardian as number, ...flags }
            : {
                student: student.id,
                ...flags,
                new_guardian: {
                  full_name: values.full_name as string,
                  name_my: values.name_my as string,
                  phone: values.phone as string,
                  email: values.email as string,
                },
              };
        await create.mutateAsync(body);
      }
      onOpenChange(false);
    } catch (error) {
      setFormError(
        placeServerErrors(
          liftNestedErrors(error),
          FORM_FIELDS[schemaKey],
          form.setError,
          text,
          tAcademics("saveFailed"),
        ),
      );
    } finally {
      inFlight.current = false;
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next && pending) return;
    onOpenChange(next);
  }

  const guardianError = fieldError(errors.guardian?.message);
  const relationError = fieldError(errors.relation?.message);

  let title: string;
  if (link) {
    const { full_name, name_my } = link.guardian_detail;
    title = t("linkModal.editTitle", { guardian: localName(full_name, name_my, locale) });
  } else {
    title = t("linkModal.addTitle", { student: localName(student.full_name, student.name_my, locale) });
  }

  let submitLabel: string;
  if (link) {
    submitLabel = pending ? tAcademics("actions.saving") : tAcademics("actions.save");
  } else {
    submitLabel = pending ? t("linkModal.adding") : t("section.add");
  }

  function searchResults() {
    if (searchText === "") {
      return <p className="text-(length:--font-size-caption) text-muted-foreground">{t("linkModal.searchHint")}</p>;
    }
    if (results.isError) {
      return (
        <EmptyState
          title={t("section.loadError")}
          role="alert"
          className="py-(--space-4)"
          action={
            <Button type="button" variant="outline" onClick={() => results.refetch()} className="px-(--space-4)">
              {tCommon("retry")}
            </Button>
          }
        />
      );
    }
    if (!results.data) {
      return <Loading />;
    }
    const found = results.data.results;
    if (found.length === 0) {
      return <p className="text-muted-foreground">{t("linkModal.noResults")}</p>;
    }
    return (
      <>
        <ul className="flex flex-col gap-(--space-2)">
          {found.map((guardian) => {
            const linked = isLinked(guardian);
            return (
              <li key={guardian.id}>
                <button
                  type="button"
                  disabled={linked}
                  onClick={() => choose(guardian)}
                  className="flex w-full min-w-0 flex-col items-start gap-(--space-1) rounded-(--button-radius) border px-(--space-3) py-(--space-2) text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-70 disabled:hover:bg-transparent"
                >
                  <span className="flex flex-wrap items-center gap-(--space-2)">
                    <span className="font-medium">{localName(guardian.full_name, guardian.name_my, locale)}</span>
                    {linked && <ToneBadge tone="neutral">{t("linkModal.alreadyLinked")}</ToneBadge>}
                  </span>
                  <span className="text-muted-foreground">{guardian.phone}</span>
                  <span className="text-(length:--font-size-caption) wrap-break-word text-muted-foreground">
                    {guardian.students.length > 0
                      ? t("linkModal.children", { names: nameList(guardian.students, locale) })
                      : t("linkModal.noChildren")}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {/* Only the first page is shown: more matches mean the admin should keep typing. */}
        {results.data.count > found.length && (
          <p className="text-(length:--font-size-caption) text-muted-foreground">{t("linkModal.searchHint")}</p>
        )}
      </>
    );
  }

  function matchLabel(guardian: Guardian): string {
    const name = localName(guardian.full_name, guardian.name_my, locale);
    return guardian.students.length > 0 ? `${name} (${nameList(guardian.students, locale)})` : name;
  }

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={title}
      hideCloseButton={pending}
      footer={
        <>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={pending} className="px-(--space-4)">
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form={formId} disabled={pending} className="px-(--space-4)">
            {submitLabel}
          </Button>
        </>
      }
    >
      {formError && <FormAlert>{formError}</FormAlert>}

      {!link && (
        <div role="group" aria-label={t("linkModal.modeLabel")} className="flex flex-wrap gap-(--space-2)">
          {(["existing", "new"] as const).map((option) => (
            <Button
              key={option}
              type="button"
              variant={mode === option ? "default" : "outline"}
              aria-pressed={mode === option}
              onClick={() => switchMode(option)}
              className="px-(--space-4)"
            >
              {option === "existing" ? t("linkModal.findExisting") : t("linkModal.addNew")}
            </Button>
          ))}
        </div>
      )}

      {!link && mode === "existing" && (
        <div className="flex flex-col gap-(--space-2)">
          {chosen ? (
            <div className="flex flex-wrap items-center justify-between gap-(--space-2) rounded-(--button-radius) bg-(--info-bg) px-(--space-3) py-(--space-2)">
              <span className="font-medium text-(--info)">
                {t("linkModal.chosen", { name: localName(chosen.full_name, chosen.name_my, locale) })}
              </span>
              <Button type="button" variant="outline" onClick={() => choose(null)} className="px-(--space-4)">
                {t("linkModal.change")}
              </Button>
            </div>
          ) : (
            <>
              <SearchBar
                value={search}
                onChange={setSearch}
                label={t("linkModal.searchLabel")}
                placeholder={t("linkModal.searchPlaceholder")}
              />
              {searchResults()}
            </>
          )}
          {guardianError && (
            <p className="text-(length:--font-size-caption) text-destructive">
              {guardianError}
            </p>
          )}
        </div>
      )}

      {/* The search sits outside the form: SearchBar is a form of its own, and forms can't nest. */}
      <form
        id={formId}
        noValidate
        // Built at submit time: onSubmit reads the inFlight ref, which must not be touched during render.
        onSubmit={(event) => form.handleSubmit(onSubmit)(event)}
        className="flex flex-col gap-(--space-4)"
      >
        {!link && mode === "new" && (
          <>
            <GuardianFields register={register} errors={errors} text={text} />
            {matches.length > 0 && (
              <div role="status" className="flex flex-col gap-(--space-2) rounded-(--button-radius) bg-(--warning-bg) px-(--space-3) py-(--space-2) text-(--warning)">
                <p className="wrap-break-word">
                  {t("linkModal.duplicateHint", { matches: matches.map(matchLabel).join("; ") })}
                </p>
                <ul className="flex flex-wrap gap-(--space-2)">
                  {matches.map((match) => {
                    const name = localName(match.full_name, match.name_my, locale);
                    return (
                      <li key={match.id}>
                        {isLinked(match) ? (
                          <span className="flex flex-wrap items-center gap-(--space-2)">
                            <span className="font-medium">{name}</span>
                            <ToneBadge tone="neutral">{t("linkModal.alreadyLinked")}</ToneBadge>
                          </span>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              switchMode("existing");
                              choose(match);
                            }}
                            className="h-auto min-h-(--button-height) px-(--space-4) whitespace-normal"
                          >
                            {t("linkModal.useMatch", { name })}
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </>
        )}

        <div className="flex flex-col gap-(--space-2) sm:w-1/2">
          <Label htmlFor={relationId}>{t("fields.relation")}</Label>
          <select
            id={relationId}
            defaultValue={link?.relation ?? ""}
            aria-invalid={relationError ? true : undefined}
            aria-describedby={relationError ? `${relationId}-error` : undefined}
            className={nativeSelectClassName}
            {...register("relation")}
          >
            <option value="" disabled>
              {t("fields.chooseRelation")}
            </option>
            {RELATIONS.map((relation) => (
              <option key={relation} value={relation}>
                {t(`relation.${relation}`)}
              </option>
            ))}
          </select>
          {relationError && (
            <p id={`${relationId}-error`} className="text-(length:--font-size-caption) text-destructive">
              {relationError}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-(--space-1)">
          <div className="flex items-center gap-(--space-2)">
            <input
              id={payerId}
              type="checkbox"
              aria-describedby={replaced ? `${payerId}-hint` : undefined}
              className="size-4 accent-(--brand-primary)"
              {...register("pays_fees")}
            />
            <Label htmlFor={payerId}>{t("fields.pays_fees")}</Label>
          </div>
          {replaced && (
            <p id={`${payerId}-hint`} className="text-(length:--font-size-caption) text-muted-foreground">
              {t("linkModal.payerReplaces", {
                name: localName(replaced.guardian_detail.full_name, replaced.guardian_detail.name_my, locale),
              })}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-(--space-1)">
          <div className="flex items-center gap-(--space-2)">
            <input
              id={contactId}
              type="checkbox"
              aria-describedby={`${contactId}-hint`}
              className="size-4 accent-(--brand-primary)"
              {...register("teachers_may_contact")}
            />
            <Label htmlFor={contactId}>{t("fields.teachers_may_contact")}</Label>
          </div>
          <p id={`${contactId}-hint`} className="text-(length:--font-size-caption) text-muted-foreground">
            {t("linkModal.contactHint")}
          </p>
        </div>
      </form>
    </Modal>
  );
}
