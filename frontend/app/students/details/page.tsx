"use client";

import { useTranslations } from "next-intl";

import { useMe } from "@/services/auth";

import { Card, Facts, PageHeader, QueryView, RequestLink, Row, Rows, SampleNotice, useDisplay } from "../_components/ui";
import { useDetails } from "../_lib/services";

export default function DetailsPage() {
  const t = useTranslations("students.details");
  const tHome = useTranslations("students.home");
  const tSubject = useTranslations("students.subjects");
  const show = useDisplay();
  const { data: me } = useMe();
  const details = useDetails();

  return (
    <>
      <PageHeader page="details" />
      <SampleNotice />
      <QueryView query={details}>
        {(data) => (
          <>
            <Card title={t("me")}>
              <Facts
                items={[
                  [t("name"), me?.full_name],
                  [t("dateOfBirth"), show.date(data.date_of_birth)],
                  [t("father"), show.text(data.father_name)],
                  [t("mother"), show.text(data.mother_name)],
                  [t("guardianPhone"), data.guardian_phone],
                  [t("address"), show.text(data.address)],
                ]}
              />
            </Card>
            <Card title={t("class")}>
              <Facts
                items={[
                  [t("school"), me?.school?.name],
                  [t("year"), show.digits(data.academic_year)],
                  [t("grade"), tHome("class", { grade: data.grade, section: data.section })],
                  [t("rollNo"), show.digits(data.roll_no)],
                  [t("classTeacher"), show.text(data.class_teacher)],
                  [t("studentNo"), data.student_no],
                ]}
              />
            </Card>
            <Card title={t("subjects")}>
              <Rows>
                {data.subjects.map(({ subject, teacher }) => (
                  <Row key={subject} title={tSubject(subject)} trailing={show.text(teacher)} />
                ))}
              </Rows>
            </Card>
            <RequestLink type="details_correction" label={t("correct")} />
          </>
        )}
      </QueryView>
      <Card title={t("helpTitle")}>
        <ul className="flex list-disc flex-col gap-(--space-2) pl-(--space-6)">
          {(["helpSafety", "helpLessons", "helpOffice"] as const).map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ul>
      </Card>
      <p className="text-muted-foreground">{t("privacy")}</p>
    </>
  );
}
