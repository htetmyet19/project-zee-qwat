"use client";

import { useState } from "react";

import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFacultyFormat } from "@/app/faculty/_lib/hooks/use-faculty-format";
import { ATTENDANCE_STATUSES } from "@/app/faculty/_lib/attendance";
import { useFacultyQuery } from "@/app/faculty/_lib/api";
import type { AttendanceSummary, Classes } from "@/app/faculty/_lib/types";

import { Card, EmptyState, QueryState, Select } from "../_components/ui";

export function Summary() {
  const { t, className, name, number } = useFacultyFormat();
  const classes = useFacultyQuery<Classes>("classes/");
  const [chosen, setChosen] = useState("");
  const classId = chosen || classes.data?.classes[0]?.id;
  const summary = useFacultyQuery<AttendanceSummary>(classId ? `attendance/summary/?class_id=${classId}` : null);

  return (
    <Card title={t("attendance.summaryTitle")}>
      <QueryState query={classes}>
        {(data) =>
          data.classes.length === 0 ? (
            <EmptyState>{t("classes.none")}</EmptyState>
          ) : (
            <div className="flex flex-col gap-(--space-4)">
              <div className="flex max-w-xs flex-col gap-(--space-2)">
                <Label htmlFor="summary-class">{t("attendance.class")}</Label>
                <Select id="summary-class" value={classId} onChange={(event) => setChosen(event.target.value)}>
                  {data.classes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {className(item)}
                    </option>
                  ))}
                </Select>
              </div>
              <QueryState query={summary}>
                {({ students }) => (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("format.student")}</TableHead>
                        {ATTENDANCE_STATUSES.map((status) => (
                          <TableHead key={status} className="text-right">
                            {t(`status.${status}`)}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {students.map((student) => (
                        <TableRow key={student.id}>
                          <TableCell className="font-medium">{name(student.name)}</TableCell>
                          {ATTENDANCE_STATUSES.map((status) => (
                            <TableCell key={status} className="text-right tabular-nums">
                              {number(student.totals[status])}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </QueryState>
            </div>
          )
        }
      </QueryState>
    </Card>
  );
}
