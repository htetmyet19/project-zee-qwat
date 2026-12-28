"use client";

// Add or edit one staff record. Add: every field, the joined date set to today
// (Asia/Yangon), and an optional "Fill from a login" picker that fills the
// name, phone and email and links that login on save. Edit: the same fields
// (saved with PATCH), a Login section that links or unlinks a login at once,
// and Delete behind its own confirm (R12: the shared DeleteRecordModal's texts
// live in admin.academics and would print the raw key `staffattendance`).
// The Staff tab remounts it (React `key`) each time it opens.

import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { type RefObject, useEffect, useId, useRef, useState } from "react";
import { useForm } from "react-hook-form";

import { FormAlert, placeServerErrors } from "@/components/academics/form-errors";
import { nativeSelectClassName } from "@/components/academics/YearSelect";
import { FormInput } from "@/components/FormInput";
import { Loading } from "@/components/Loading";
import { Modal } from "@/components/Modal";
import { ToneBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { usedByEntries } from "@/lib/academic-helpers";
import { ApiError } from "@/lib/api";
import { yangonToday } from "@/lib/finance-oversight";
import { STAFF_TYPES, type StaffFormInput, type StaffFormValues, staffSchema } from "@/lib/staff-forms";
import { displayName, staffBadges, staffMessageText } from "@/lib/staff-helpers";
import { apiErrorToFieldErrors } from "@/lib/user-form";
import {
  useDeleteStaff,
  useLinkStaffAccount,
  useSaveStaff,
  useStaffAccountOptions,
  useUnlinkStaffAccount,
} from "@/services/staff";
import type { StaffAccountOption, StaffMember } from "@/types/staff";

// The fields the form shows; a server message for any other field (e.g. `user`) goes in the form's alert.
const FIELDS = [
  "staff_code",
  "full_name",
  "name_my",
  "position",
  "position_my",
  "staff_type",
  "joined_on",
  "left_on",
  "phone",
  "email",
  "address",
  "is_active",
] as const;

export interface StaffFormModalProps {
  /** The record to edit; null for the add form. */
  staff: StaffMember | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** After a save or delete, with the name by the display rule; the modal then closes itself. */
  onDone: (result: { kind: "added" | "saved" | "deleted"; name: string }) => void;
  /** Where focus goes after an add or a delete (a deleted record's row is gone). */
  returnFocusTo: RefObject<HTMLElement | null>;
}

export function StaffFormModal({ staff, open, onOpenChange, onDone, returnFocusTo }: StaffFormModalProps) {
  const t = useTranslations("admin.staff");
  const tRoles = useTranslations("roles");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const isAdd = staff === null;

  const save = useSaveStaff();
  const remove = useDeleteStaff();
  const link = useLinkStaffAccount();
  const unlink = useUnlinkStaffAccount();

  // The form's copy of the record: link and unlink answer with the updated row.
  const [current, setCurrent] = useState(staff);
  const [view, setView] = useState<"form" | "delete">("form");
  const [deleted, setDeleted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginNotice, setLoginNotice] = useState("");
  const [picking, setPicking] = useState(false);
  const [linkChoice, setLinkChoice] = useState("");
  const [fillChoice, setFillChoice] = useState("");
  // Set before a save is sent, cleared when it settles: a second press in the same tick sends nothing.
  const inFlight = useRef(false);
  const backRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  // Which button gets focus after the view switches (the one pressed is gone).
  const focusAfterSwitch = useRef<RefObject<HTMLButtonElement | null> | null>(null);

  const formId = useId();
  const typeId = useId();
  const activeId = useId();
  const fillId = useId();
  const linkId = useId();
  const loginHeadingId = useId();

  const options = useStaffAccountOptions(open && (isAdd || picking));
  const optionList = options.data ?? [];

  const pending = save.isPending || remove.isPending || link.isPending || unlink.isPending;
  const name = current ? displayName(current, locale) : "";

  const form = useForm<StaffFormInput, unknown, StaffFormValues>({
    resolver: zodResolver(staffSchema),
    defaultValues: {
      staff_code: staff?.staff_code ?? "",
      full_name: staff?.full_name ?? "",
      name_my: staff?.name_my ?? "",
      position: staff?.position ?? "",
      position_my: staff?.position_my ?? "",
      staff_type: staff?.staff_type ?? "teaching",
      joined_on: staff?.joined_on ?? yangonToday(),
      left_on: staff?.left_on ?? "",
      phone: staff?.phone ?? "",
      email: staff?.email ?? "",
      address: staff?.address ?? "",
      is_active: staff?.is_active ?? true,
      user: null,
    },
  });
  const {
    register,
    formState: { errors },
  } = form;

  useEffect(() => {
    focusAfterSwitch.current?.current?.focus();
    focusAfterSwitch.current = null;
  }, [view]);

  function text(message: string): string {
    return staffMessageText(message, t, locale);
  }

  function fieldError(message: string | undefined): string | undefined {
    return message ? text(message) : undefined;
  }

  /** The text for a refused link, unlink or delete: `detail` or the first field message, else the generic one. */
  function actionErrorText(error: unknown): string {
    if (error instanceof ApiError) {
      const { form: detail, fields } = apiErrorToFieldErrors(error);
      const message = detail ?? Object.values(fields)[0];
      if (message) return text(message);
    }
    return t("genericError");
  }

  function handleOpenChange(next: boolean) {
    if (!next && pending) return;
    onOpenChange(next);
  }

  function onSubmit(values: StaffFormValues) {
    if (inFlight.current) return;
    inFlight.current = true;
    setFormError(null);
    save.mutate(
      { id: staff?.id, body: values },
      {
        onSuccess: (saved) => {
          onDone({ kind: isAdd ? "added" : "saved", name: displayName(saved, locale) });
          onOpenChange(false);
        },
        onError: (error) => setFormError(placeServerErrors(error, FIELDS, form.setError, text, t("genericError"))),
        onSettled: () => {
          inFlight.current = false;
        },
      },
    );
  }

  /** "Fill from a login": fills what the login has and links it on save; "No login" keeps what's typed. */
  function fillFrom(value: string) {
    setFillChoice(value);
    const chosen = optionList.find((option) => String(option.id) === value);
    if (!chosen) {
      form.setValue("user", null);
      return;
    }
    const how = { shouldDirty: true, shouldValidate: form.formState.isSubmitted };
    form.setValue("full_name", chosen.full_name, how);
    if (chosen.phone) form.setValue("phone", chosen.phone, how);
    if (chosen.email) form.setValue("email", chosen.email, how);
    form.setValue("user", chosen.id);
  }

  const linkValue = linkChoice || (optionList[0] ? String(optionList[0].id) : "");

  function linkLogin() {
    if (!current || !linkValue) return;
    setLoginError(null);
    setLoginNotice("");
    link.mutate(
      { id: current.id, user: Number(linkValue) },
      {
        onSuccess: (row) => {
          setCurrent(row);
          setPicking(false);
          setLinkChoice("");
          setLoginNotice(t("form.linked", { email: row.user?.email ?? "" }));
        },
        onError: (error) => setLoginError(actionErrorText(error)),
      },
    );
  }

  function unlinkLogin() {
    if (!current) return;
    setLoginError(null);
    setLoginNotice("");
    unlink.mutate(current.id, {
      onSuccess: (row) => {
        setCurrent(row);
        setLoginNotice(t("form.unlinked"));
      },
      onError: (error) => setLoginError(actionErrorText(error)),
    });
  }

  function showDelete() {
    setDeleteError(null);
    focusAfterSwitch.current = backRef;
    setView("delete");
  }

  function backToForm() {
    focusAfterSwitch.current = deleteRef;
    setView("form");
  }

  function confirmDelete() {
    if (!current) return;
    setDeleteError(null);
    remove.mutate(current.id, {
      onSuccess: () => {
        setDeleted(true);
        onDone({ kind: "deleted", name });
        onOpenChange(false);
      },
      onError: (error) => {
        const marks = usedByEntries(error)?.find((entry) => entry.key === "staffattendance");
        setDeleteError(marks ? t("form.deleteBlocked", { count: marks.count }) : actionErrorText(error));
      },
    });
  }

  function optionLabel(option: StaffAccountOption): string {
    return t("form.loginOption", { name: option.full_name, email: option.email, role: tRoles(option.role) });
  }

  const typeError = fieldError(errors.staff_type?.message);
  const activeError = fieldError(errors.is_active?.message);

  const title =
    view === "delete" ? t("form.deleteTitle", { name }) : isAdd ? t("form.addTitle") : t("form.editTitle", { name });

  const footer =
    view === "delete" ? (
      <>
        <Button ref={backRef} variant="outline" onClick={backToForm} disabled={pending} className="px-(--space-4)">
          {t("form.back")}
        </Button>
        <Button variant="destructive" onClick={confirmDelete} disabled={pending} className="px-(--space-4)">
          {t("form.confirmDelete")}
        </Button>
      </>
    ) : (
      <>
        {!isAdd && (
          <Button
            ref={deleteRef}
            variant="destructive"
            onClick={showDelete}
            disabled={pending}
            className="px-(--space-4) sm:mr-auto"
          >
            {t("form.delete")}
          </Button>
        )}
        <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={pending} className="px-(--space-4)">
          {tCommon("cancel")}
        </Button>
        <Button type="submit" form={formId} disabled={save.isPending} className="px-(--space-4)">
          {save.isPending ? t("form.saving") : t("form.save")}
        </Button>
      </>
    );

  return (
    <Modal
      open={open}
      onOpenChange={handleOpenChange}
      title={title}
      description={view === "delete" ? t("form.deleteDescription") : undefined}
      size={view === "delete" ? "sm" : "lg"}
      hideCloseButton={pending}
      // The add button opened the add form; a deleted record's row is gone. Otherwise focus returns to the row.
      returnFocusTo={isAdd || deleted ? returnFocusTo : undefined}
      footer={footer}
    >
      {view === "delete" ? (
        deleteError && <FormAlert>{deleteError}</FormAlert>
      ) : (
        <>
          {!isAdd && current && (
            <section
              aria-labelledby={loginHeadingId}
              className="flex flex-col gap-(--space-3) rounded-(--card-radius) border p-(--space-4)"
            >
              <h3 id={loginHeadingId} className="font-medium">
                {t("form.login")}
              </h3>
              {loginError && <FormAlert>{loginError}</FormAlert>}
              {current.user ? (
                <div className="flex flex-wrap items-center justify-between gap-(--space-3)">
                  <div className="flex min-w-0 flex-col gap-(--space-1)">
                    <span className="break-all">
                      {t("list.loginRole", { email: current.user.email, role: tRoles(current.user.role) })}
                    </span>
                    <div className="flex flex-wrap gap-(--space-1)">
                      {staffBadges(current)
                        .filter((badge) => badge === "loginInactive" || badge === "loginRoleChanged")
                        .map((badge) => (
                          <ToneBadge key={badge} tone="warning">
                            {t(`badges.${badge}`)}
                          </ToneBadge>
                        ))}
                    </div>
                  </div>
                  <Button variant="outline" onClick={unlinkLogin} disabled={pending} className="px-(--space-4)">
                    {t("form.unlink")}
                  </Button>
                </div>
              ) : picking ? (
                options.isPending ? (
                  <Loading />
                ) : options.isError ? (
                  <p className="text-(--error)">{t("genericError")}</p>
                ) : optionList.length === 0 ? (
                  <p className="text-muted-foreground">{t("form.noOptions")}</p>
                ) : (
                  <div className="flex flex-col gap-(--space-2) sm:flex-row sm:items-end">
                    <div className="flex min-w-0 flex-1 flex-col gap-(--space-2)">
                      <Label htmlFor={linkId}>{t("form.chooseLogin")}</Label>
                      <select
                        id={linkId}
                        value={linkValue}
                        onChange={(event) => setLinkChoice(event.target.value)}
                        className={nativeSelectClassName}
                      >
                        {optionList.map((option) => (
                          <option key={option.id} value={String(option.id)}>
                            {optionLabel(option)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Button onClick={linkLogin} disabled={pending} className="px-(--space-4)">
                      {t("form.link")}
                    </Button>
                  </div>
                )
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-(--space-3)">
                  <p className="text-muted-foreground">{t("form.noLinkedLogin")}</p>
                  <Button variant="outline" onClick={() => setPicking(true)} disabled={pending} className="px-(--space-4)">
                    {t("form.linkLogin")}
                  </Button>
                </div>
              )}
              <p role="status" className={loginNotice ? "text-(--success)" : "sr-only"}>
                {loginNotice}
              </p>
            </section>
          )}

          <form
            id={formId}
            noValidate
            // handleSubmit runs in the event, not during render: onSubmit reads the in-flight ref.
            onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
            className="flex flex-col gap-(--space-4)"
          >
            {formError && <FormAlert>{formError}</FormAlert>}

            {isAdd && optionList.length > 0 && (
              <div className="flex flex-col gap-(--space-2)">
                <Label htmlFor={fillId}>{t("form.fillFromLogin")}</Label>
                <select
                  id={fillId}
                  value={fillChoice}
                  onChange={(event) => fillFrom(event.target.value)}
                  aria-describedby={`${fillId}-hint`}
                  className={nativeSelectClassName}
                >
                  <option value="">{t("form.noLoginChoice")}</option>
                  {optionList.map((option) => (
                    <option key={option.id} value={String(option.id)}>
                      {optionLabel(option)}
                    </option>
                  ))}
                </select>
                <p id={`${fillId}-hint`} className="text-(length:--font-size-caption) text-muted-foreground">
                  {t("form.fillHint")}
                </p>
              </div>
            )}

            <FormInput
              label={t("form.staffCode")}
              autoComplete="off"
              error={fieldError(errors.staff_code?.message)}
              containerClassName="sm:w-1/2"
              {...register("staff_code")}
            />
            <div className="grid gap-(--space-4) sm:grid-cols-2">
              <FormInput
                label={t("form.fullName")}
                autoComplete="off"
                error={fieldError(errors.full_name?.message)}
                {...register("full_name")}
              />
              <FormInput
                label={t("form.nameMy")}
                optional
                autoComplete="off"
                lang="my"
                error={fieldError(errors.name_my?.message)}
                {...register("name_my")}
              />
            </div>
            <div className="grid gap-(--space-4) sm:grid-cols-2">
              <FormInput
                label={t("form.position")}
                autoComplete="off"
                error={fieldError(errors.position?.message)}
                {...register("position")}
              />
              <FormInput
                label={t("form.positionMy")}
                optional
                autoComplete="off"
                lang="my"
                error={fieldError(errors.position_my?.message)}
                {...register("position_my")}
              />
            </div>
            <div className="grid gap-(--space-4) sm:grid-cols-2">
              <div className="flex flex-col gap-(--space-2)">
                <Label htmlFor={typeId}>{t("form.staffType")}</Label>
                <select
                  id={typeId}
                  aria-invalid={typeError ? true : undefined}
                  aria-describedby={typeError ? `${typeId}-error` : undefined}
                  className={nativeSelectClassName}
                  {...register("staff_type")}
                >
                  {STAFF_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(`staffType.${type}`)}
                    </option>
                  ))}
                </select>
                {typeError && (
                  <p id={`${typeId}-error`} className="text-(length:--font-size-caption) text-destructive">
                    {typeError}
                  </p>
                )}
              </div>
              <FormInput
                label={t("form.joinedOn")}
                type="date"
                error={fieldError(errors.joined_on?.message)}
                {...register("joined_on")}
              />
            </div>
            <div className="grid gap-(--space-4) sm:grid-cols-2">
              <FormInput
                label={t("form.leftOn")}
                optional
                type="date"
                hint={t("form.leftOnHint")}
                error={fieldError(errors.left_on?.message)}
                {...register("left_on")}
              />
              <FormInput
                label={t("form.phone")}
                type="tel"
                inputMode="tel"
                autoComplete="off"
                hint={t("form.phoneHint")}
                error={fieldError(errors.phone?.message)}
                {...register("phone")}
              />
            </div>
            <div className="grid gap-(--space-4) sm:grid-cols-2">
              <FormInput
                label={t("form.email")}
                optional
                type="email"
                autoComplete="off"
                error={fieldError(errors.email?.message)}
                {...register("email")}
              />
              <FormInput
                label={t("form.address")}
                optional
                autoComplete="off"
                error={fieldError(errors.address?.message)}
                {...register("address")}
              />
            </div>
            <div className="flex flex-col gap-(--space-1)">
              <div className="flex items-center gap-(--space-2)">
                <input
                  id={activeId}
                  type="checkbox"
                  aria-describedby={`${activeId}-hint${activeError ? ` ${activeId}-error` : ""}`}
                  aria-invalid={activeError ? true : undefined}
                  className="size-4 accent-(--brand-primary)"
                  {...register("is_active")}
                />
                <Label htmlFor={activeId}>{t("form.active")}</Label>
              </div>
              <p id={`${activeId}-hint`} className="text-(length:--font-size-caption) text-muted-foreground">
                {t("form.activeHint")}
              </p>
              {activeError && (
                <p id={`${activeId}-error`} className="text-(length:--font-size-caption) text-destructive">
                  {activeError}
                </p>
              )}
            </div>
          </form>
        </>
      )}
    </Modal>
  );
}
