"use client";

import { Check } from "lucide-react";
import { Suspense, useState } from "react";

import { Button } from "@/components/ui/button";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { useUrlValues } from "@/app/faculty/_lib/hooks/use-url-values";
import { dateOrNothing } from "@/app/faculty/_lib/dates";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { AttendanceOptions, AttendanceSession, RegisterPage } from "@/app/faculty/_lib/types";

import { DayStepper } from "../_components/DayStepper";
import { Card, Choice, EmptyState, Loading, PageHeader, QueryState, Status } from "../_components/ui";
import { SubmittedRegister } from "./SubmittedRegister";
import { Summary } from "./Summary";
import { TakeRegister } from "./TakeRegister";

const keyOf = (session: Pick<AttendanceSession, "class" | "slot_id">) => `${session.class.id}/${session.slot_id ?? ""}`;

export default function AttendancePage() {
  // Reading the address needs a Suspense boundary.
  return (
    <Suspense fallback={<Loading />}>
      <Attendance />
    </Suspense>
  );
}

function Attendance() {
  const { t, className, date: showDate } = useFacultyFormat();
  const [url, setUrl] = useUrlValues();
  const [view, setView] = useState<"register" | "summary">("register");
  const [date, classId, slotId] = [dateOrNothing(url("date")), url("class"), url("slot")];
  const options = useFacultyQuery<AttendanceOptions>(`attendance/options/${date ? `?date=${date}` : ""}`);

  const sessions = options.data?.sessions ?? [];
  // A timetable link always names a period; when attendance is taken once a day, only the class counts.
  const session = sessions.find(
    (item) => item.class.id === classId && (options.data?.mode === "day" || (item.slot_id ?? "") === slotId),
  );
  const day = date || options.data?.date;
  const register = useFacultyQuery<RegisterPage>(
    session && day
      ? `attendance/register/?class_id=${session.class.id}&date=${day}${session.slot_id ? `&slot_id=${session.slot_id}` : ""}`
      : null,
  );

  return (
    <>
      <PageHeader title={t("attendance.title")} />
      <div className="flex flex-col gap-(--space-6)">
        <Choice
          label={t("attendance.view")}
          value={view}
          onChange={setView}
          options={[
            { value: "register", label: t("attendance.register") },
            { value: "summary", label: t("attendance.summary") },
          ]}
        />
        {view === "summary" ? (
          <Summary />
        ) : (
          <QueryState query={options}>
            {(data) => (
              <>
                <DayStepper
                  label={showDate(data.date)}
                  date={data.date}
                  today={data.today}
                  min={data.term_starts}
                  max={data.today}
                  onChange={(next) => setUrl({ date: next === data.today ? "" : next })}
                />
                {sessions.length === 0 ? (
                  <EmptyState title={t("attendance.noClasses")} />
                ) : (
                  <section>
                    <h2 className="mb-(--space-2) font-semibold">{t("attendance.chooseClass")}</h2>
                    <ul className="grid grid-cols-2 gap-(--space-2) sm:grid-cols-3 lg:grid-cols-4">
                      {sessions.map((item) => (
                        <li key={keyOf(item)}>
                          <SessionButton
                            session={item}
                            selected={item === session}
                            onClick={() => setUrl({ class: item.class.id, slot: item.slot_id ?? "" })}
                          />
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {session && (
                  <QueryState query={register}>
                    {(page) => (
                      <Card
                        title={t("format.classDate", { class: className(page.class), date: showDate(page.date) })}
                        action={page.register ? <Status value="submitted" /> : undefined}
                      >
                        {page.register ? (
                          <SubmittedRegister key={page.register.id} page={page} register={page.register} />
                        ) : (
                          <TakeRegister key={`${keyOf(session)}/${page.date}`} page={page} />
                        )}
                      </Card>
                    )}
                  </QueryState>
                )}
              </>
            )}
          </QueryState>
        )}
      </div>
    </>
  );
}

function SessionButton({
  session,
  selected,
  onClick,
}: {
  session: AttendanceSession;
  selected: boolean;
  onClick: () => void;
}) {
  const { t, className, name, time } = useFacultyFormat();
  return (
    <Button
      variant={selected ? "default" : "outline"}
      aria-pressed={selected}
      onClick={onClick}
      className="h-auto min-h-14 w-full flex-col items-start gap-0 px-(--space-4) py-(--space-2) text-left whitespace-normal"
    >
      <span className="text-base font-semibold">{className(session.class)}</span>
      {session.slot_id && session.lesson && (
        <span className="font-normal">
          {time(session.lesson.starts)} {name(session.lesson.subject.name)}
        </span>
      )}
      <span className="flex items-center gap-(--space-1) font-normal">
        {session.submitted && <Check aria-hidden className="size-4" />}
        {t(session.submitted ? "attendance.sent" : "attendance.notSent")}
      </span>
    </Button>
  );
}
