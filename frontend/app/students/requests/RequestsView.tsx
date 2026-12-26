"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { useForm, type UseFormRegisterReturn, useWatch } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { Card, FormMessage, PageHeader, QueryView, Row, Rows, StatusBadge, useDisplay } from "../_components/ui";
import { todayInYangon } from "../_lib/dates";
import {
  blankForm,
  rejectedFields,
  type RequestForm,
  requestSchema,
  REQUESTS_PAGE_SIZE,
  useCancelRequest,
  useRequests,
  useSubmitRequest,
  usesStartDate,
} from "../_lib/requests";
import { LEAVE_REASONS, REQUEST_TYPES, type RequestType, type StudentRequest } from "../_lib/types";

const CHOICE =
  "flex min-h-11 cursor-pointer items-center gap-(--space-3) rounded-(--button-radius) border px-(--space-3) py-(--space-2) has-checked:border-primary has-checked:bg-(--active-bg) has-focus-visible:ring-3 has-focus-visible:ring-ring/50";
const TICK = "size-5 shrink-0 accent-(--primary) outline-none";

export function RequestsView({ initialType }: { initialType: RequestType }) {
  return (
    <>
      <PageHeader page="requests" />
      <NewRequest initialType={initialType} />
      <RequestList />
    </>
  );
}

/** Large tap targets instead of a dropdown: every choice is visible at once. */
function ChoiceGroup({
  legend,
  options,
  error,
  ...input
}: {
  legend: string;
  options: { value: string; label: string }[];
  error?: ReactNode;
} & UseFormRegisterReturn) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-(--space-2)" aria-describedby={error ? `${input.name}-error` : undefined}>
      <legend className="mb-(--space-2) font-medium">{legend}</legend>
      {options.map(({ value, label }) => (
        <label key={value} className={CHOICE}>
          <input type="radio" value={value} className={TICK} {...input} />
          {label}
        </label>
      ))}
      {error}
    </fieldset>
  );
}

function NewRequest({ initialType }: { initialType: RequestType }) {
  const t = useTranslations("students.requests");
  const submit = useSubmitRequest();
  const today = todayInYangon();
  const {
    register,
    handleSubmit,
    control,
    reset,
    setError,
    formState: { errors },
  } = useForm<RequestForm>({
    resolver: zodResolver(requestSchema),
    defaultValues: blankForm(initialType, today),
  });
  const [type, leaveReason] = useWatch({ control, name: ["type", "leave_reason"] });
  const isLeave = type === "leave";

  const onSubmit = (form: RequestForm) =>
    submit.mutate(form, {
      onSuccess: () => reset(blankForm(form.type, today)),
      onError: (error) => {
        for (const name of rejectedFields(error)) {
          setError(name, { message: "invalid" });
        }
      },
    });

  /** Props that connect an input to its error message. */
  const field = (name: keyof RequestForm) => ({
    id: name,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
    ...register(name),
  });
  const errorFor = (name: keyof RequestForm) =>
    errors[name] && (
      <p id={`${name}-error`} className="text-destructive">
        {t(`errors.${errors[name].message ?? "invalid"}`)}
      </p>
    );

  return (
    <Card title={t("new")}>
      <form noValidate className="flex flex-col gap-(--space-6)" onSubmit={handleSubmit(onSubmit)}>
        <ChoiceGroup
          legend={t("type")}
          options={REQUEST_TYPES.map((value) => ({ value, label: t(`types.${value}`) }))}
          error={errorFor("type")}
          {...register("type", {
            // Start the new type clean, so an answer never carries over unseen.
            onChange: (event) => {
              submit.reset();
              reset(blankForm(event.target.value, today));
            },
          })}
        />

        {isLeave && (
          <ChoiceGroup
            legend={t("leaveReason")}
            options={LEAVE_REASONS.map((value) => ({ value, label: t(`leaveReasons.${value}`) }))}
            error={errorFor("leave_reason")}
            {...register("leave_reason")}
          />
        )}

        {usesStartDate(type) && (
          <div className="flex flex-col gap-(--space-2)">
            <Label htmlFor="start_date" className="text-base">{t(isLeave ? "firstDay" : "day")}</Label>
            <Input type="date" className="h-11 text-base md:text-base" {...field("start_date")} />
            {errorFor("start_date")}
          </div>
        )}
        {isLeave && (
          <div className="flex flex-col gap-(--space-2)">
            <Label htmlFor="end_date" className="text-base">{t("lastDay")}</Label>
            <Input type="date" className="h-11 text-base md:text-base" {...field("end_date")} />
            {errorFor("end_date")}
          </div>
        )}

        <div className="flex flex-col gap-(--space-2)">
          <Label htmlFor="reason" className="text-base">
            {t(`words.${isLeave && leaveReason === "other" ? "leaveOther" : type}`)}
          </Label>
          <textarea
            rows={3}
            maxLength={1000}
            className="w-full rounded-(--button-radius) border border-input bg-transparent px-(--space-3) py-(--space-2) outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
            {...field("reason")}
          />
          {errorFor("reason")}
        </div>

        {isLeave && (
          <div className="flex flex-col gap-(--space-2)">
            <label className={CHOICE}>
              <input type="checkbox" className={TICK} {...field("guardian_informed")} />
              {t("guardian")}
            </label>
            {errorFor("guardian_informed")}
          </div>
        )}

        {submit.isSuccess && <FormMessage tone="success">{t("sent")}</FormMessage>}
        {submit.isError && <FormMessage tone="error">{t("sendFailed")}</FormMessage>}
        <Button type="submit" className="h-12 text-base" disabled={submit.isPending}>
          {submit.isPending ? t("sending") : t("send")}
        </Button>
      </form>
    </Card>
  );
}

function RequestList() {
  const t = useTranslations("students.requests");
  const show = useDisplay();
  const [page, setPage] = useState(1);
  const requests = useRequests(page);
  const cancel = useCancelRequest();
  const [confirming, setConfirming] = useState<number | null>(null);
  const pages = Math.ceil((requests.data?.count ?? 0) / REQUESTS_PAGE_SIZE);

  return (
    <Card title={t("mine")}>
      {cancel.isError && (
        <div className="mb-(--space-3)">
          <FormMessage tone="error">{t("cancelFailed")}</FormMessage>
        </div>
      )}
      <QueryView query={requests} isEmpty={(data) => data.count === 0} empty={t("none")}>
        {(data) => (
          <Rows>
            {data.results.map((request) => (
              <Row
                key={request.id}
                title={t(`types.${request.type}`)}
                detail={
                  <div className="flex flex-col items-start gap-(--space-2)">
                    <StatusBadge status={request.status} />
                    <RequestDetail request={request} />
                    {request.status === "pending" &&
                      (confirming === request.id ? (
                        <div className="flex flex-wrap gap-(--space-2)">
                          <Button
                            variant="destructive"
                            className="h-11"
                            disabled={cancel.isPending}
                            onClick={() => cancel.mutate(request.id, { onSettled: () => setConfirming(null) })}
                          >
                            {t("confirmCancel")}
                          </Button>
                          <Button variant="outline" className="h-11" onClick={() => setConfirming(null)}>
                            {t("keep")}
                          </Button>
                        </div>
                      ) : (
                        <Button variant="outline" className="h-11" onClick={() => setConfirming(request.id)}>
                          {t("cancel")}
                        </Button>
                      ))}
                  </div>
                }
              />
            ))}
          </Rows>
        )}
      </QueryView>
      {pages > 1 && (
        <div className="mt-(--space-4) flex items-center justify-between">
          <Button variant="outline" className="h-11" disabled={page === 1} onClick={() => setPage(page - 1)}>
            {t("newer")}
          </Button>
          <span>{show.digits(t("page", { page, pages }))}</span>
          <Button variant="outline" className="h-11" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            {t("older")}
          </Button>
        </div>
      )}
    </Card>
  );
}

function RequestDetail({ request }: { request: StudentRequest }) {
  const t = useTranslations("students.requests");
  const show = useDisplay();
  return (
    <div>
      {request.start_date && (
        <p>
          {show.date(request.start_date)}
          {request.end_date && request.end_date !== request.start_date && ` – ${show.date(request.end_date)}`}
        </p>
      )}
      {request.leave_reason && <p className="text-foreground">{t(`leaveReasons.${request.leave_reason}`)}</p>}
      {request.reason && <p className="whitespace-pre-line text-foreground">{request.reason}</p>}
      {request.review_note && <p className="font-medium text-foreground">{t("note", { note: request.review_note })}</p>}
      <p className="text-(length:--font-size-caption)">{t("sentOn", { date: show.moment(request.created_at) })}</p>
    </div>
  );
}
