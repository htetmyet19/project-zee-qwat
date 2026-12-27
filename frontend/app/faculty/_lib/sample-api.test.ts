import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { beforeEach, describe, expect, it } from "vitest";

import { readError } from "./errors";
import { resetSample, sampleGet, sampleSend, sampleUpload } from "./sample-api";
import type {
  Assignment,
  AssignmentDetail,
  AttendanceOptions,
  AttendanceSummary,
  Classes,
  Dashboard,
  Exams,
  FacultySettings,
  LeavePage,
  MarkSheetPage,
  Notices,
  NotificationItem,
  PaperProgress,
  Recipients,
  RegisterPage,
  RequestItem,
  Resource,
  StudentProgress,
  TeacherContext,
  Thread,
  Timetable,
} from "./types";

const TODAY = "2026-12-30";

beforeEach(resetSample);

/** The error a screen would show. */
async function refused(work: Promise<unknown>) {
  try {
    await work;
  } catch (error) {
    return readError(error);
  }
  throw new Error("expected a refusal");
}

const register = (classId = "c-11a") =>
  sampleGet<RegisterPage>(`attendance/register/?class_id=${classId}&date=${TODAY}`);
const papers = () => sampleGet<PaperProgress[]>("marks/");
const paperWith = async (status: string) => (await papers()).find((paper) => paper.open && paper.status === status)!;

describe("reading", () => {
  it("answers every list and page the portal opens", async () => {
    for (const path of [
      "context/", "dashboard/", "profile/", "classes/", "timetable/", "requests/?kind=leave", "students/", "notices/",
      "events/", "notifications/", "leave/", "messages/", "messages/recipients/", "settings/", "attendance/options/",
      "assignments/", "resources/", "exams/", "marks/",
    ]) {
      expect(await sampleGet(path), path).toBeTruthy();
    }
  });

  it("answers 404 for an unknown path or record", async () => {
    for (const path of ["nothing/", "marks/nobody/", "assignments/nobody/", "students/nobody/"]) {
      expect((await refused(sampleGet(path))).code, path).toBe("not_found");
    }
  });

  it("hands out copies, so a screen cannot change the data by accident", async () => {
    (await sampleGet<Classes>("classes/")).classes.length = 0;
    expect((await sampleGet<Classes>("classes/")).classes.length).toBeGreaterThan(0);
  });

  it("tells the same story as the Parents sample data", async () => {
    expect((await sampleGet<TeacherContext>("context/")).today).toBe(TODAY);
    expect((await sampleGet<TeacherContext>("context/")).name.en).toBe("Daw Hnin Wai");
    const aungMyat = await sampleGet<StudentProgress>("students/s-1001/");
    expect(aungMyat).toMatchObject({ code: "DPS-2026-0147", class: { grade: 11, section: "A" } });
    expect(aungMyat.marks).toMatchObject([{ mark: 91, max_mark: 100, published: true }]);
    expect((await sampleGet<StudentProgress>("students/s-1002/")).marks[0].mark).toBe(81);
  });

  it("counts on Home agree with the lists behind them", async () => {
    const home = await sampleGet<Dashboard>("dashboard/");
    const work = await sampleGet<Assignment[]>("assignments/");
    const open = (await papers()).filter((paper) => paper.open && ["not_started", "draft"].includes(paper.status));
    const today = await sampleGet<Timetable>(`timetable/?start=${TODAY}&end=${TODAY}`);
    expect(home.counts.pending_grading).toBe(work.reduce((total, item) => total + item.pending, 0));
    expect(home.marks_to_enter.map((item) => item.id).sort()).toEqual(open.map((item) => item.id).sort());
    expect(home.lessons).toHaveLength(today.lessons.length);
    expect(home.counts).toMatchObject({ registers_total: 3, registers_done: 0 });
    expect(home.focus).toMatchObject({ when: "next", attendance: "open" });
  });

  it("has no lessons at weekends or on school holidays", async () => {
    const { lessons } = await sampleGet<Timetable>("timetable/?start=2027-01-01&end=2027-01-05");
    expect(new Set(lessons.map((lesson) => lesson.date))).toEqual(new Set(["2027-01-05"]));
    expect((await sampleGet<AttendanceOptions>("attendance/options/?date=2026-12-25")).sessions).toEqual([]);
  });
});

describe("attendance", () => {
  const all = (page: RegisterPage, status: string) =>
    page.students.map((student) => ({ student_id: student.id, status }));
  const submit = (entries: unknown) =>
    sampleSend<RegisterPage>({
      method: "POST",
      path: "attendance/register/",
      body: { class_id: "c-11a", date: TODAY, slot_id: null, entries },
    });

  it("locks a submitted register and updates Home and the totals", async () => {
    const page = await register();
    const summary = `attendance/summary/?class_id=c-11a`;
    const before = (await sampleGet<AttendanceSummary>(summary)).students[0].totals.late;
    await submit(all(page, "late"));
    expect((await register()).register!.entries[page.students[0].id]).toBe("late");
    expect((await sampleGet<AttendanceSummary>(summary)).students[0].totals.late).toBe(before + 1);
    expect((await sampleGet<Dashboard>("dashboard/")).counts.registers_done).toBe(1);
    expect((await refused(submit(all(page, "present")))).code).toBe("register_exists");
  });

  it("refuses a register with a student left out", async () => {
    const page = await register();
    const error = await refused(submit(all(page, "present").slice(1)));
    expect(error).toMatchObject({ code: "attendance_incomplete", fields: { [page.students[0].id]: "required" } });
    expect((await register()).register).toBeNull();
  });

  it("keeps the original while a correction waits, and allows one at a time", async () => {
    const page = await register();
    const { register: saved } = await submit(all(page, "late"));
    const student_id = page.students[0].id;
    const correct = (status: string) =>
      sampleSend({
        method: "POST",
        path: `attendance/registers/${saved!.id}/corrections/`,
        body: { reason: "Parent phoned", changes: [{ student_id, status }] },
      });
    expect((await refused(correct("late"))).code).toBe("no_changes");
    await correct("excused");
    const after = (await register()).register!;
    expect(after.entries[student_id]).toBe("late");
    expect(after.corrections).toMatchObject([{ status: "pending", changes: [{ from: "late", to: "excused" }] }]);
    expect((await refused(correct("absent"))).code).toBe("correction_pending");
  });

  it("refuses the future and dates outside the term", async () => {
    expect((await refused(sampleGet("attendance/options/?date=2026-12-31"))).code).toBe("attendance_future_date");
    expect((await refused(sampleGet("attendance/options/?date=2026-07-01"))).code).toBe("attendance_outside_term");
  });
});

describe("marks", () => {
  it("saves a draft, submits it, then locks it", async () => {
    const { id } = await paperWith("not_started");
    const sheet = await sampleGet<MarkSheetPage>(`marks/${id}/`);
    const send = (method: "PUT" | "POST", entries: unknown, version: number) =>
      sampleSend<MarkSheetPage>({
        method,
        path: `marks/${id}/${method === "POST" ? "submit/" : ""}`,
        body: { version, entries },
      });
    const [first, second, ...rest] = sheet.students;
    const some = [
      { student_id: first.id, mark: "၃၅.၅", absent: false },
      { student_id: second.id, mark: null, absent: true },
      ...rest.map((student) => ({ student_id: student.id, mark: "", absent: false })),
    ];
    const draft = await send("PUT", some, sheet.version);
    expect(draft.status).toBe("draft");
    expect(draft.students.slice(0, 3)).toMatchObject([
      { mark: 35.5, absent: false }, { mark: null, absent: true }, { mark: null, absent: false },
    ]);
    expect((await refused(send("PUT", some, sheet.version))).code).toBe("marks_changed");
    expect((await refused(send("POST", some, draft.version))).fields[rest[0].id]).toBe("required");
    const above = [{ ...some[0], mark: "999" }];
    expect(await refused(send("PUT", above, draft.version))).toMatchObject({
      code: "marks_invalid", params: { max: sheet.paper.max_mark }, fields: { [first.id]: "above_maximum" },
    });

    const full = some.map((row) => (row.mark === "" ? { ...row, mark: "0" } : row));
    const done = await send("POST", full, draft.version);
    expect(done).toMatchObject({ status: "submitted", locked: true });
    expect((await refused(send("PUT", full, done.version))).code).toBe("marks_locked");
  });

  it("records a correction without changing the submitted marks", async () => {
    const { id } = await paperWith("submitted");
    const [student] = (await sampleGet<MarkSheetPage>(`marks/${id}/`)).students;
    await sampleSend({
      method: "POST",
      path: `marks/${id}/corrections/`,
      body: { reason: "Page 2", changes: [{ student_id: student.id, mark: "1", absent: false }] },
    });
    const after = await sampleGet<MarkSheetPage>(`marks/${id}/`);
    expect(after.students[0].mark).toBe(student.mark);
    expect(after.corrections[0]).toMatchObject({ status: "pending", changes: [{ to: { mark: 1, absent: false } }] });
  });

  it("keeps exams that have not been held closed", async () => {
    const coming = (await papers()).find((paper) => !paper.open)!;
    const error = await refused(
      sampleSend({ method: "PUT", path: `marks/${coming.id}/`, body: { version: 0, entries: [] } }),
    );
    expect(error.code).toBe("exam_not_held_yet");
  });
});

describe("homework and files", () => {
  const draft = {
    class_id: "c-10a", subject_id: "maths", title: "Sets", instructions: "Do 1 to 5", due_at: "2027-01-08T09:00",
    max_points: "၂၀", file_id: null,
  };

  it("goes from draft to published, and then cannot be edited", async () => {
    const made = await sampleSend<Assignment>({ method: "POST", path: "assignments/", body: draft });
    expect(made).toMatchObject({ status: "draft", max_points: 20, class: { grade: 10, section: "A" } });
    await sampleSend({ method: "POST", path: `assignments/${made.id}/publish/` });
    const page = await sampleGet<AssignmentDetail>(`assignments/${made.id}/`);
    expect(page.status).toBe("published");
    expect(page.students.length).toBeGreaterThan(0);
    const edit = sampleSend({ method: "PUT", path: `assignments/${made.id}/`, body: draft });
    expect((await refused(edit)).code).toBe("already_published");
  });

  it("refuses missing fields and a due time that has passed", async () => {
    const empty = sampleSend({ method: "POST", path: "assignments/", body: { ...draft, title: " " } });
    expect((await refused(empty)).fields).toEqual({ title: "required" });
    const late = await sampleSend<Assignment>({
      method: "POST", path: "assignments/", body: { ...draft, due_at: "2026-12-01T09:00" },
    });
    const publish = sampleSend({ method: "POST", path: `assignments/${late.id}/publish/` });
    expect((await refused(publish)).fields).toEqual({ due_at: "due_in_past" });
  });

  it("returns checked work with its points", async () => {
    const item = (await sampleGet<Assignment[]>("assignments/")).find((row) => row.pending > 0)!;
    const page = await sampleGet<AssignmentDetail>(`assignments/${item.id}/`);
    const student = page.students.find((row) => row.submission?.status === "submitted")!;
    const grade = (points: string) =>
      sampleSend({
        method: "PUT",
        path: `submissions/${student.submission!.id}/grade/`,
        body: { points, feedback: "Clear", return: true },
      });
    expect((await refused(grade("9999"))).fields).toEqual({ points: "above_maximum" });
    await grade("၅");
    const after = await sampleGet<AssignmentDetail>(`assignments/${item.id}/`);
    expect(after.pending).toBe(item.pending - 1);
    expect(after.students.find((row) => row.id === student.id)!.submission).toMatchObject({
      points: 5, feedback: "Clear", status: "returned",
    });
    expect((await sampleGet<StudentProgress>(`students/${student.id}/`)).assignments[0].points).toBe(5);
  });

  it("keeps the name of a chosen file, and refuses other file types", async () => {
    const file = await sampleUpload(new File(["%PDF"], "sets.pdf"));
    const made = await sampleSend<Assignment>({
      method: "POST", path: "assignments/", body: { ...draft, file_id: file.id },
    });
    expect(made.attachment).toEqual({ id: file.id, name: "sets.pdf", size: 4 });
    expect((await refused(sampleUpload(new File(["x"], "virus.exe")))).code).toBe("file_type_not_allowed");
  });

  it("accepts approved links only, and archives instead of deleting", async () => {
    const body = { class_id: "c-10b", subject_id: "maths", kind: "link", status: "published", title: "Lines", body: "" };
    const save = (url: string) =>
      sampleSend<Resource>({ method: "POST", path: "resources/", body: { ...body, url, file_id: null } });
    for (const url of ["https://bad.example/x", "http://wikipedia.org/x", "https://notwikipedia.org/x", "nonsense"]) {
      expect((await refused(save(url))).fields, url).toEqual({ url: "link_not_approved" });
    }
    const made = await save("https://en.wikipedia.org/wiki/Line");
    await sampleSend({ method: "DELETE", path: `resources/${made.id}/` });
    const { resources } = await sampleGet<{ resources: Resource[] }>("resources/");
    expect(resources.find((row) => row.id === made.id)!.status).toBe("archived");
  });
});

describe("requests, announcements and messages", () => {
  const ask = (body: object) => sampleSend<RequestItem>({ method: "POST", path: "requests/", body });

  it("keeps every request waiting for the school office", async () => {
    const [lesson] = (await sampleGet<Timetable>("timetable/?start=2027-01-05&end=2027-01-05")).lessons;
    const paper = (await sampleGet<Exams>("exams/")).exams[0].papers[0];
    for (const body of [
      { kind: "contact_correction", phone: "09 777 000 111", address: "" },
      { kind: "allocation_change", class_id: "c-10a" },
      { kind: "schedule_change", slot_id: lesson.slot_id, date: lesson.date },
      { kind: "exam_issue", paper_id: paper.id },
      { kind: "student_referral", student_id: "s-1001", category: "academic" },
      { kind: "safeguarding", student_id: null },
      { kind: "leave", leave_type: "medical", starts_on: "2027-01-19", ends_on: "2027-01-20", file_id: null },
    ]) {
      await ask({ ...body, reason: "Because" });
      const [row] = await sampleGet<RequestItem[]>(`requests/?kind=${body.kind}`);
      expect(row, body.kind).toMatchObject({ kind: body.kind, status: "pending", reason: "Because" });
      expect((await refused(ask({ ...body, reason: "Because" }))).code, body.kind).toMatch(/already_sent|overlaps/);
    }
    expect((await sampleGet<LeavePage>("leave/")).requests[0].payload.starts_on).toBe("2027-01-19");
  });

  it("explains a wrong request", async () => {
    const leave = { kind: "leave", leave_type: "casual", reason: "Trip" };
    const backwards = await refused(ask({ ...leave, starts_on: "2027-01-20", ends_on: "2027-01-19" }));
    expect(backwards.fields).toEqual({ ends_on: "end_before_start" });
    expect((await refused(ask({ kind: "contact_correction", phone: "", reason: "x" }))).code).toBe("no_changes");
    expect((await refused(ask({ kind: "safeguarding", reason: "" }))).fields).toEqual({ reason: "required" });
  });

  it("sends an announcement for approval and does not publish it", async () => {
    const draft = await sampleSend<{ id: string }>({
      method: "POST", path: "notices/", body: { class_id: "c-10b", title: "Rulers", body: "Bring one" },
    });
    await sampleSend({ method: "POST", path: `notices/${draft.id}/submit/` });
    const notices = await sampleGet<Notices>("notices/");
    expect(notices.mine[0]).toMatchObject({ id: draft.id, status: "pending" });
    expect(notices.published.some((row) => row.id === draft.id)).toBe(false);
    const again = sampleSend({ method: "POST", path: `notices/${draft.id}/submit/` });
    expect((await refused(again)).code).toBe("already_submitted");
  });

  it("holds messages to families for review, and marks notifications read", async () => {
    const { students } = await sampleGet<Recipients>("messages/recipients/");
    const student = students.find((row) => row.guardians.length > 0)!;
    expect(students.some((row) => row.guardians.length === 0)).toBe(true); // a guardian who opted out
    const made = await sampleSend<Thread>({
      method: "POST",
      path: "messages/",
      body: { channel: "guardian", student_id: student.id, guardian_id: student.guardians[0].id, subject: "Hi", body: "A" },
    });
    await sampleSend({ method: "POST", path: `messages/${made.id}/replies/`, body: { body: "B" } });
    const [thread] = await sampleGet<Thread[]>("messages/");
    expect(thread.messages.map((row) => [row.body, row.status])).toEqual([["A", "pending"], ["B", "pending"]]);

    expect((await sampleGet<TeacherContext>("context/")).unread).toBeGreaterThan(0);
    await sampleSend({ method: "POST", path: "notifications/" });
    expect((await sampleGet<TeacherContext>("context/")).unread).toBe(0);
    expect((await sampleGet<NotificationItem[]>("notifications/")).every((row) => row.read)).toBe(true);
  });

  it("saves remarks and notification choices", async () => {
    await sampleSend({ method: "POST", path: "students/s-1001/remarks/", body: { text: "Helpful" } });
    expect((await sampleGet<StudentProgress>("students/s-1001/")).remarks[0].text).toBe("Helpful");
    await sampleSend({ method: "PATCH", path: "settings/", body: { notifications: { notices: false } } });
    expect((await sampleGet<FacultySettings>("settings/")).notifications).toEqual({
      decisions: true, notices: false, messages: true,
    });
  });
});

it("PR 1 sends nothing to a Faculty backend", () => {
  const root = path.join(process.cwd(), "app", "faculty");
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter(
    (file) => /\.tsx?$/.test(file) && !/\.test\./.test(file),
  );
  expect(files.length).toBeGreaterThan(30);
  for (const file of files) {
    expect(readFileSync(path.join(root, file), "utf8"), file).not.toMatch(/\b(apiFetch|fetch)\(|\/api\//);
  }
});
