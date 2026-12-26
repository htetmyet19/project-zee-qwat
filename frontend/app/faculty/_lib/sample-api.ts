// Answers the Faculty portal's requests from sample data, in the browser.
// Loaded only by api.ts. Delete it together with sample-data.ts when the real
// API is connected (pull request 2).
//
// It uses the same paths, answers and error codes as the Django version, but
// checks only what a screen needs to show. The real rules (school isolation,
// permissions, audit) belong to the server and are tested there.
//
// Changes stay in memory, so reloading the page starts the demo again. Nobody
// plays the school office here: whatever is sent to it stays "waiting".

import { ApiError } from "@/lib/api";

import { ATTENDANCE_STATUSES, type AttendanceStatus } from "./attendance";
import { addDays, weekday } from "./dates";
import { parseMark } from "./marks";
import {
  APPROVED_HOSTS,
  CLASSES,
  COVERED,
  createSampleData,
  DUTIES,
  EVENTS,
  EXAMS,
  isSchoolDay,
  LEAVE_BALANCES,
  NOW,
  ownAttendance,
  PROFILE,
  type SampleAssignment,
  type SampleClass,
  type SampleData,
  SLOTS,
  SUBJECTS,
  SUBSTITUTE,
  TEACHER,
  TERMS,
  TODAY,
} from "./sample-data";
import type {
  Assignment,
  AssignmentDetail,
  AttendanceOptions,
  AttendanceSession,
  Classes,
  ClassRef,
  Dashboard,
  Exams,
  FileRef,
  LeavePage,
  Lesson,
  MarkSheetPage,
  MarkValue,
  NoticeItem,
  Paper,
  PaperProgress,
  Recipients,
  RegisterPage,
  RequestItem,
  Resource,
  StudentProgress,
  StudentRef,
  Thread,
} from "./types";

type Body = Record<string, unknown>;

let db: SampleData = createSampleData();
let files: Record<string, FileRef> = {};
let created = 0;

export function resetSample() {
  db = createSampleData();
  files = {};
  created = 0;
}

const newId = (kind: string) => `${kind}-new-${++created}`;

function fail(code: string, status = 400, more: { fields?: Record<string, string>; params?: Body } = {}): never {
  throw new ApiError(status, { code, ...more });
}

function found<T>(row: T | undefined, code = "not_found"): T {
  return row ?? fail(code, 404);
}

// --- Reading what a form sent -------------------------------------------------

/** Collects one error per field, so the form can show them all at once. */
class Fields {
  readonly errors: Record<string, string> = {};
  constructor(private readonly body: Body) {}

  text(name: string, required = true): string {
    const value = this.body[name];
    const text = typeof value === "string" ? value.trim() : "";
    if (required && !text) {
      this.errors[name] = "required";
    }
    return text;
  }

  points(name: string, max: number): number {
    const result = parseMark(String(this.body[name] ?? ""), { max_mark: max, decimal_places: 2 });
    if ("error" in result) {
      this.errors[name] = result.error;
      return 0;
    }
    return result.value;
  }

  check(params?: Body) {
    if (Object.keys(this.errors).length > 0) {
      fail("validation_failed", 400, { fields: this.errors, params });
    }
  }
}

function chosenFile(body: Body): FileRef | null {
  return typeof body.file_id === "string" ? found(files[body.file_id], "file_not_found") : null;
}

// --- Classes, students and lessons ----------------------------------------------

const classRef = ({ id, grade, section, room }: ClassRef): ClassRef => ({ id, grade, section, room });
const studentRef = ({ id, code, name }: StudentRef): StudentRef => ({ id, code, name });
const classOf = (id: unknown) => found(CLASSES.find((item) => item.id === id), "class_not_assigned");
const classOfStudent = (id: unknown) =>
  found(CLASSES.find((item) => item.students.some((student) => student.id === id)));
const studentOf = (id: unknown) => found(classOfStudent(id).students.find((student) => student.id === id));
const term = TERMS[0];

function lessons(start: string, end: string): Lesson[] {
  const list: Lesson[] = [];
  for (let date = start; date <= end; date = addDays(date, 1)) {
    if (!isSchoolDay(date) || !TERMS.some((item) => item.starts <= date && date <= item.ends)) {
      continue;
    }
    for (const slot of SLOTS.filter((item) => item.weekdays.includes(weekday(date)))) {
      const covered = COVERED.find((item) => item.date === date && item.slot_id === slot.id);
      list.push({
        slot_id: slot.id,
        date,
        period: slot.period,
        starts: slot.starts,
        ends: slot.ends,
        room: slot.class.room,
        class: slot.class,
        subject: SUBJECTS.maths,
        role: covered ? "covered" : "own",
        note: covered?.note ?? "",
        other: covered?.other ?? null,
      });
    }
    for (const lesson of SUBSTITUTE.filter((item) => item.date === date)) {
      list.push({ ...lesson, room: lesson.class.room, role: "substitute" });
    }
  }
  return list.sort((a, b) => `${a.date}${a.starts}`.localeCompare(`${b.date}${b.starts}`));
}

function classes(termId: string | null): Classes {
  const chosen = termId ? found(TERMS.find((item) => item.id === termId)) : term;
  const weekly = (id: string) =>
    SLOTS.filter((slot) => slot.class.id === id).reduce((total, slot) => total + slot.weekdays.length, 0);
  return {
    terms: TERMS.map(({ id, name, current }) => ({ id, name, current })),
    term_id: chosen.id,
    classes: CLASSES.map((item) => ({
      ...classRef(item),
      subjects: [{ ...SUBJECTS.maths, weekly_periods: weekly(item.id) }],
      students: chosen.current ? item.students.map(studentRef) : null,
    })),
    weekly_periods: CLASSES.reduce((total, item) => total + weekly(item.id), 0),
  };
}

// --- Attendance -------------------------------------------------------------------

function checkDate(date: string) {
  if (date > TODAY) {
    fail("attendance_future_date");
  }
  if (date < term.starts) {
    fail("attendance_outside_term");
  }
}

const registerOf = (classId: string, date: string) =>
  db.registers.find((row) => row.class_id === classId && row.date === date);

function sessions(date: string): AttendanceSession[] {
  const day = lessons(date, date).filter((lesson) => lesson.role === "own");
  return !isSchoolDay(date)
    ? []
    : CLASSES.map((item) => ({
        class: classRef(item),
        slot_id: null,
        lesson: day.find((lesson) => lesson.class.id === item.id) ?? null,
        submitted: registerOf(item.id, date) !== undefined,
      }));
}

function options(date: string): AttendanceOptions {
  checkDate(date);
  return { mode: "day", date, today: TODAY, term_starts: term.starts, sessions: sessions(date) };
}

function registerPage(classId: unknown, date: string): RegisterPage {
  checkDate(date);
  const item = classOf(classId);
  const session = sessions(date).find((row) => row.class.id === item.id) ?? fail("no_class_that_day");
  const register = registerOf(item.id, date);
  return {
    ...session,
    date,
    students: item.students.map(studentRef),
    register: register
      ? {
          id: register.id,
          submitted_at: register.submitted_at,
          submitted_by: TEACHER,
          entries: register.entries,
          corrections: register.corrections,
        }
      : null,
  };
}

const rows = (value: unknown) => (Array.isArray(value) ? (value as Body[]) : fail("invalid_request"));

function submitRegister(body: Body): RegisterPage {
  const date = String(body.date);
  const page = registerPage(body.class_id, date);
  if (page.register) {
    fail("register_exists", 409);
  }
  const sent = Object.fromEntries(rows(body.entries).map((row) => [row.student_id, row.status as AttendanceStatus]));
  const missing = page.students.filter((student) => !ATTENDANCE_STATUSES.includes(sent[student.id]));
  if (missing.length > 0) {
    fail("attendance_incomplete", 400, { fields: Object.fromEntries(missing.map(({ id }) => [id, "required"])) });
  }
  db.registers.push({
    id: newId("register"),
    class_id: page.class.id,
    date,
    submitted_at: NOW,
    entries: sent,
    corrections: [],
  });
  return registerPage(page.class.id, date);
}

function correctRegister(id: string, body: Body) {
  const register = found(db.registers.find((row) => row.id === id));
  const form = new Fields(body);
  const reason = form.text("reason");
  form.check();
  const changes = rows(body.changes)
    .map((row) => ({
      student_id: String(row.student_id),
      from: register.entries[String(row.student_id)],
      to: row.status as AttendanceStatus,
    }))
    .filter((change) => change.from !== change.to);
  addCorrection(register.corrections, reason, changes);
}

/** The original stays as it is; the change only waits for the school office. */
function addCorrection<Change>(
  list: { id: string; status: string; reason: string; changes: Change[]; decision_note: string; created_at: string }[],
  reason: string,
  changes: Change[],
) {
  if (changes.length === 0) {
    fail("no_changes");
  }
  if (list.some((row) => row.status === "pending")) {
    fail("correction_pending", 409);
  }
  list.unshift({ id: newId("correction"), status: "pending", reason, changes, decision_note: "", created_at: NOW });
}

function attendanceTotals(item: SampleClass, studentId: string) {
  const totals: Record<AttendanceStatus, number> = { present: 0, late: 0, absent: 0, excused: 0 };
  for (const register of db.registers) {
    if (register.class_id === item.id && register.entries[studentId]) {
      totals[register.entries[studentId]] += 1;
    }
  }
  return totals;
}

// --- Homework and teaching files -----------------------------------------------------

function assignmentJson(row: SampleAssignment): Assignment {
  const { submissions, class_id, ...rest } = row;
  return {
    ...rest,
    class: classRef(classOf(class_id)),
    subject: SUBJECTS.maths,
    received: submissions.length,
    pending: submissions.filter((item) => item.status === "submitted").length,
  };
}

const assignmentOf = (id: string) => found(db.assignments.find((row) => row.id === id));

function assignmentPage(id: string): AssignmentDetail {
  const row = assignmentOf(id);
  return {
    ...assignmentJson(row),
    students: classOf(row.class_id).students.map((student) => ({
      ...studentRef(student),
      submission: row.submissions.find((item) => item.student_id === student.id) ?? null,
    })),
  };
}

function saveAssignment(body: Body, id?: string): Assignment {
  const row = id ? assignmentOf(id) : undefined;
  if (row && row.status !== "draft") {
    fail("already_published", 409);
  }
  const form = new Fields(body);
  const values = {
    title: form.text("title"),
    instructions: form.text("instructions"),
    due_at: form.text("due_at"),
    max_points: form.points("max_points", 1000),
  };
  form.check();
  const saved = {
    ...values,
    class_id: classOf(body.class_id).id,
    attachment: row?.attachment && row.attachment.id === body.file_id ? row.attachment : chosenFile(body),
  };
  if (row) {
    return assignmentJson(Object.assign(row, saved));
  }
  const made: SampleAssignment = { id: newId("homework"), status: "draft", submissions: [], ...saved };
  db.assignments.unshift(made);
  return assignmentJson(made);
}

function publishAssignment(id: string): Assignment {
  const row = assignmentOf(id);
  if (row.status !== "draft") {
    fail("already_published", 409);
  }
  if (row.due_at <= NOW) {
    fail("validation_failed", 400, { fields: { due_at: "due_in_past" } });
  }
  row.status = "published";
  return assignmentJson(row);
}

function gradeWork(id: string, body: Body) {
  const row = found(db.assignments.find((item) => item.submissions.some((work) => work.id === id)));
  const work = found(row.submissions.find((item) => item.id === id));
  const form = new Fields(body);
  const points = form.points("points", row.max_points);
  form.check({ max: row.max_points });
  if (work.status === "returned" && body.return !== true) {
    fail("already_returned", 409);
  }
  return Object.assign(work, {
    points,
    feedback: form.text("feedback", false),
    status: body.return === true ? "returned" : "submitted",
  });
}

const resourceOf = (id: string) => found(db.resources.find((row) => row.id === id));

function linkIsApproved(url: string): boolean {
  if (!URL.canParse(url)) {
    return false;
  }
  const { protocol, hostname, username } = new URL(url);
  return (
    protocol === "https:" &&
    username === "" &&
    APPROVED_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`))
  );
}

function saveResource(body: Body, id?: string): Resource {
  const row = id ? resourceOf(id) : undefined;
  const form = new Fields(body);
  const kind = form.text("kind") as Resource["kind"];
  const title = form.text("title");
  const text = form.text("body", false);
  const url = form.text("url", kind === "link");
  form.check();
  const file = row?.file && row.file.id === body.file_id ? row.file : chosenFile(body);
  if (kind === "link" && !linkIsApproved(url)) {
    fail("validation_failed", 400, { fields: { url: "link_not_approved" }, params: { hosts: APPROVED_HOSTS.join(", ") } });
  }
  if (kind !== "link" && !file && (kind === "worksheet" || !text)) {
    fail("validation_failed", 400, { fields: { [kind === "worksheet" ? "file" : "body"]: "required" } });
  }
  const saved: Resource = {
    id: row?.id ?? newId("resource"),
    class: classRef(classOf(body.class_id)),
    subject: SUBJECTS.maths,
    kind,
    title,
    body: text,
    url: kind === "link" ? url : "",
    file: kind === "link" ? null : file,
    status: body.status === "published" ? "published" : "draft",
    updated_at: NOW,
  };
  db.resources = [saved, ...db.resources.filter((item) => item.id !== saved.id)];
  return saved;
}

// --- Exams and marks --------------------------------------------------------------------

const teaches = (paper: Paper) => CLASSES.some((item) => item.id === paper.class.id);
const allPapers = EXAMS.flatMap((exam) => exam.papers);
const myPapers = allPapers.filter(teaches).sort((a, b) => b.date.localeCompare(a.date));
const paperOf = (id: string) => found(myPapers.find((paper) => paper.id === id));
const isOpen = (id: string) => ["draft", "returned"].includes(db.sheets[id]?.status ?? "draft");

function paperProgress(paper: Paper): PaperProgress {
  const sheet = db.sheets[paper.id];
  return {
    ...paper,
    status: sheet?.status ?? "not_started",
    entered: Object.keys(sheet?.marks ?? {}).length,
    students: classOf(paper.class.id).students.length,
    open: paper.date <= TODAY,
  };
}

function exams(): Exams {
  return {
    exams: EXAMS.map((exam) => ({
      ...exam,
      papers: exam.papers.map((paper) => ({
        ...paper,
        duty: DUTIES[paper.id] ?? null,
        teaching: teaches(paper),
        can_submit_question_paper: teaches(paper) && paper.date > TODAY,
        question_paper: db.questionPapers[paper.id] ?? null,
      })),
    })),
  };
}

function markPage(id: string): MarkSheetPage {
  const paper = paperOf(id);
  const sheet = db.sheets[id];
  return {
    paper,
    open: paper.date <= TODAY,
    status: sheet?.status ?? "not_started",
    locked: !isOpen(id),
    version: sheet?.version ?? 0,
    review_note: "",
    students: classOf(paper.class.id).students.map((student) => ({
      ...studentRef(student),
      ...(sheet?.marks[student.id] ?? { mark: null, absent: false }),
    })),
    corrections: sheet?.corrections ?? [],
  };
}

/** Student ID -> value for the filled rows. Reports every wrong row at once. */
function readMarks(paper: Paper, value: unknown, everyone: boolean): Record<string, MarkValue> {
  const marks: Record<string, MarkValue> = {};
  const fields: Record<string, string> = {};
  for (const row of rows(value)) {
    const id = String(row.student_id);
    const result = row.absent ? { value: null } : parseMark(String(row.mark ?? ""), paper);
    if (!("error" in result)) {
      marks[id] = { mark: result.value, absent: result.value === null };
    } else if (everyone || result.error !== "required") {
      fields[id] = result.error;
    }
  }
  if (Object.keys(fields).length > 0) {
    fail("marks_invalid", 400, { fields, params: { max: paper.max_mark } });
  }
  return marks;
}

function saveMarks(id: string, body: Body, submitting: boolean): MarkSheetPage {
  const page = markPage(id);
  if (!page.open) {
    fail("exam_not_held_yet", 409);
  }
  if (page.locked) {
    fail("marks_locked", 409);
  }
  if (body.version !== page.version) {
    fail("marks_changed", 409);
  }
  db.sheets[id] = {
    marks: readMarks(page.paper, body.entries, submitting),
    status: submitting ? "submitted" : "draft",
    version: page.version + 1,
    corrections: page.corrections,
  };
  return markPage(id);
}

function correctMarks(id: string, body: Body) {
  const { paper, locked } = markPage(id);
  if (!locked) {
    fail("marks_not_submitted", 409);
  }
  const form = new Fields(body);
  const reason = form.text("reason");
  form.check();
  const sheet = db.sheets[id];
  const changes = Object.entries(readMarks(paper, body.changes, false))
    .map(([student_id, to]) => ({ student_id, from: sheet.marks[student_id], to }))
    .filter(({ from, to }) => from.mark !== to.mark || from.absent !== to.absent);
  addCorrection(sheet.corrections, reason, changes);
}

// --- Requests to the school office ----------------------------------------------------------

const requestsOf = (kind: string) => db.requests.filter((row) => row.kind === kind);

/** What each kind keeps, and which record it is about. */
const REQUEST_KINDS: Record<string, (body: Body, form: Fields) => [RequestItem["payload"], string | null]> = {
  contact_correction(body, form) {
    const entries = (["phone", "address"] as const)
      .map((key) => [key, form.text(key, false)] as const)
      .filter(([key, value]) => value && value !== PROFILE[key]);
    return entries.length > 0 ? [Object.fromEntries(entries), null] : fail("no_changes");
  },
  allocation_change(body) {
    if (!body.class_id) {
      return [{}, null];
    }
    const { id, grade, section } = classOf(body.class_id);
    return [{ grade, section }, id];
  },
  schedule_change(body) {
    const date = String(body.date);
    const lesson = found(
      lessons(date, date).find((item) => item.slot_id === body.slot_id),
      "lesson_not_assigned",
    );
    const { period, starts, class: of } = lesson;
    return [{ date, period, starts, grade: of.grade, section: of.section }, lesson.slot_id];
  },
  exam_issue: (body) => [{}, found(allPapers.find((paper) => paper.id === body.paper_id)).id],
  student_referral(body, form) {
    const category = form.text("category");
    return [{ category }, studentOf(body.student_id).id];
  },
  safeguarding: (body) => [{}, body.student_id ? studentOf(body.student_id).id : null],
  leave(body, form) {
    const payload = {
      leave_type: form.text("leave_type"),
      starts_on: form.text("starts_on"),
      ends_on: form.text("ends_on"),
    };
    if (payload.starts_on && payload.ends_on && payload.ends_on < payload.starts_on) {
      form.errors.ends_on = "end_before_start";
    }
    form.check();
    const overlaps = requestsOf("leave").some(
      (row) => String(row.payload.starts_on) <= payload.ends_on && String(row.payload.ends_on) >= payload.starts_on,
    );
    return overlaps ? fail("leave_overlaps", 409) : [payload, null];
  },
};

function createRequest(body: Body): RequestItem {
  const kind = String(body.kind);
  const read = REQUEST_KINDS[kind] ?? fail("invalid_request");
  const form = new Fields(body);
  const reason = form.text("reason");
  const [payload, target_id] = read(body, form);
  form.check();
  const about = JSON.stringify([payload, target_id, reason]);
  if (requestsOf(kind).some((row) => JSON.stringify([row.payload, row.target_id, row.reason]) === about)) {
    fail("request_already_sent", 409);
  }
  const row: RequestItem = {
    id: newId("request"),
    kind,
    status: "pending",
    reason,
    payload,
    target_id,
    file: chosenFile(body),
    decision_note: "",
    created_at: NOW,
  };
  db.requests.unshift(row);
  return row;
}

// --- Announcements and messages --------------------------------------------------------------

function saveNotice(body: Body, id?: string): NoticeItem {
  const row = id ? ownNotice(id) : undefined;
  const form = new Fields(body);
  const title = form.text("title");
  const text = form.text("body");
  form.check();
  const values = {
    class: classRef(classOf(body.class_id)),
    title: { en: title, my: title },
    body: { en: text, my: text },
    status: "draft" as const,
  };
  if (row) {
    return Object.assign(row, values);
  }
  const made = { ...values, id: newId("notice"), author: TEACHER, decision_note: "", date: NOW, mine: true };
  db.notices.unshift(made);
  return made;
}

function ownNotice(id: string) {
  const row = found(db.notices.find((item) => item.id === id && item.mine));
  return ["draft", "rejected"].includes(row.status) ? row : fail("already_submitted", 409);
}

/** Messages to families wait until the school office has read them. */
function message(channel: Thread["channel"], body: string): Thread["messages"][number] {
  return {
    id: newId("message"),
    sender: "teacher",
    body,
    status: channel === "admin" ? "sent" : "pending",
    created_at: NOW,
  };
}

function startThread(body: Body): Thread {
  const form = new Fields(body);
  const channel = form.text("channel") as Thread["channel"];
  const subject = form.text("subject");
  const text = form.text("body");
  if (channel === "guardian" || channel === "student") {
    form.text("student_id");
  }
  if (channel === "guardian") {
    form.text("guardian_id");
  }
  form.check();
  const student = channel === "admin" ? null : studentOf(body.student_id);
  const guardian =
    channel === "guardian"
      ? found(student?.guardians.find((item) => item.id === body.guardian_id), "recipient_not_allowed")
      : null;
  const thread: Thread = {
    id: newId("thread"),
    channel,
    subject,
    student: student && studentRef(student),
    guardian,
    messages: [message(channel, text)],
  };
  db.threads.unshift(thread);
  return thread;
}

function reply(id: string, body: Body): Thread {
  const thread = found(db.threads.find((row) => row.id === id));
  const form = new Fields(body);
  const text = form.text("body");
  form.check();
  thread.messages.push(message(thread.channel, text));
  db.threads = [thread, ...db.threads.filter((row) => row !== thread)];
  return thread;
}

// --- Pages that combine several lists ------------------------------------------------------------

function dashboard(): Dashboard {
  const today = lessons(TODAY, TODAY).map((lesson) => ({
    ...lesson,
    attendance: registerOf(lesson.class.id, TODAY) ? ("submitted" as const) : ("open" as const),
  }));
  const registers = sessions(TODAY);
  const [leave] = requestsOf("leave");
  return {
    now: NOW,
    has_term: true,
    lessons: today,
    focus: { ...today[0], when: "next" }, // NOW is always before the first lesson
    counts: {
      registers_total: registers.length,
      registers_done: registers.filter((item) => item.submitted).length,
      pending_grading: db.assignments.reduce((total, row) => total + assignmentJson(row).pending, 0),
      upcoming_classes: today.length,
    },
    marks_to_enter: myPapers
      .filter((paper) => paper.date <= TODAY && isOpen(paper.id))
      .map(paperProgress)
      .map(({ id, class: of, subject, students, entered }) => ({ id, class: of, subject, left: students - entered })),
    leave: leave
      ? { status: leave.status, starts_on: String(leave.payload.starts_on), ends_on: String(leave.payload.ends_on) }
      : null,
    notices: db.notices.filter((row) => row.status === "published").slice(0, 3),
  };
}

function studentPage(id: string): StudentProgress {
  const item = classOfStudent(id);
  return {
    ...studentRef(studentOf(id)),
    class: classRef(item),
    attendance: attendanceTotals(item, id),
    marks: myPapers
      .filter((paper) => !isOpen(paper.id) && db.sheets[paper.id].marks[id])
      .map((paper) => ({
        ...db.sheets[paper.id].marks[id],
        id: paper.id,
        exam: paper.exam,
        subject: paper.subject,
        max_mark: paper.max_mark,
        published: db.sheets[paper.id].status === "published",
      })),
    assignments: db.assignments.flatMap((row) =>
      row.submissions
        .filter((work) => work.student_id === id && work.status === "returned")
        .map((work) => ({
          id: work.id,
          title: row.title,
          subject: SUBJECTS.maths,
          points: work.points ?? 0,
          max_points: row.max_points,
        })),
    ),
    remarks: db.remarks.filter((row) => row.student_id === id),
    referrals: requestsOf("student_referral").filter((row) => row.target_id === id),
  };
}

function leavePage(): LeavePage {
  return {
    attendance: ownAttendance(),
    balances: LEAVE_BALANCES,
    requests: requestsOf("leave").map((row) =>
      row.status === "approved"
        ? { ...row, lessons: lessons(String(row.payload.starts_on), String(row.payload.ends_on)) }
        : row,
    ),
  };
}

function recipients(): Recipients {
  return {
    needs_review: true,
    students: CLASSES.flatMap((item) =>
      item.students.map((student) => ({
        ...studentRef(student),
        class: classRef(item),
        guardians: student.guardians,
      })),
    ),
  };
}

function addRemark(id: string, body: Body) {
  const form = new Fields(body);
  const text = form.text("text");
  form.check();
  const row = { id: newId("remark"), student_id: studentOf(id).id, text, author: TEACHER, created_at: NOW };
  db.remarks.unshift(row);
  return row;
}

function sendQuestionPaper(id: string, body: Body) {
  const paper = paperOf(id);
  if (paper.date <= TODAY) {
    fail("exam_already_held", 409);
  }
  db.questionPapers[paper.id] = chosenFile(body) ?? fail("validation_failed", 400, { fields: { file_id: "required" } });
}

// --- Paths ------------------------------------------------------------------------------------------

type Handler = (id: string, input: { query: URLSearchParams; body: Body }) => unknown;

/** The same paths as the Django version. ":id" is one path segment. */
const ROUTES: Record<string, Handler> = {
  "GET context/": () => ({
    name: TEACHER,
    today: TODAY,
    attendance_mode: "day",
    unread: db.notifications.filter((row) => !row.read).length,
  }),
  "GET dashboard/": dashboard,
  "GET profile/": () => PROFILE,
  "GET classes/": (_, { query }) => classes(query.get("term_id")),
  "GET timetable/": (_, { query }) => {
    const start = query.get("start") ?? TODAY;
    return { today: TODAY, lessons: lessons(start, query.get("end") ?? start) };
  },
  "GET requests/": (_, { query }) => requestsOf(query.get("kind") ?? ""),
  "POST requests/": (_, { body }) => createRequest(body),

  "GET attendance/options/": (_, { query }) => options(query.get("date") ?? TODAY),
  "GET attendance/register/": (_, { query }) => registerPage(query.get("class_id"), query.get("date") ?? TODAY),
  "POST attendance/register/": (_, { body }) => submitRegister(body),
  "POST attendance/registers/:id/corrections/": (id, { body }) => correctRegister(id, body),
  "GET attendance/summary/": (_, { query }) => {
    const item = classOf(query.get("class_id"));
    return {
      students: item.students.map((student) => ({
        ...studentRef(student),
        totals: attendanceTotals(item, student.id),
      })),
    };
  },

  "GET assignments/": () => db.assignments.map(assignmentJson),
  "POST assignments/": (_, { body }) => saveAssignment(body),
  "GET assignments/:id/": assignmentPage,
  "PUT assignments/:id/": (id, { body }) => saveAssignment(body, id),
  "POST assignments/:id/publish/": publishAssignment,
  "PUT submissions/:id/grade/": (id, { body }) => gradeWork(id, body),
  "GET resources/": () => ({ approved_hosts: APPROVED_HOSTS, resources: db.resources }),
  "POST resources/": (_, { body }) => saveResource(body),
  "PUT resources/:id/": (id, { body }) => saveResource(body, id),
  "DELETE resources/:id/": (id) => Object.assign(resourceOf(id), { status: "archived" }),

  "GET exams/": exams,
  "POST exams/papers/:id/question-paper/": (id, { body }) => sendQuestionPaper(id, body),
  "GET marks/": () => myPapers.map(paperProgress),
  "GET marks/:id/": markPage,
  "PUT marks/:id/": (id, { body }) => saveMarks(id, body, false),
  "POST marks/:id/submit/": (id, { body }) => saveMarks(id, body, true),
  "POST marks/:id/corrections/": (id, { body }) => correctMarks(id, body),

  "GET students/": () => CLASSES.map((item) => ({ ...classRef(item), students: item.students.map(studentRef) })),
  "GET students/:id/": studentPage,
  "POST students/:id/remarks/": (id, { body }) => addRemark(id, body),

  "GET notices/": () => ({
    can_draft: true,
    needs_approval: true,
    published: db.notices.filter((row) => row.status === "published"),
    mine: db.notices.filter((row) => row.mine),
  }),
  "POST notices/": (_, { body }) => saveNotice(body),
  "PUT notices/:id/": (id, { body }) => saveNotice(body, id),
  "POST notices/:id/submit/": (id) => Object.assign(ownNotice(id), { status: "pending" }),
  "GET events/": () => EVENTS,
  "GET notifications/": () => db.notifications,
  "POST notifications/": () => db.notifications.forEach((row) => (row.read = true)),

  "GET leave/": leavePage,
  "GET messages/": () => db.threads,
  "POST messages/": (_, { body }) => startThread(body),
  "GET messages/recipients/": recipients,
  "POST messages/:id/replies/": (id, { body }) => reply(id, body),
  "GET settings/": () => db.settings,
  "PATCH settings/": (_, { body }) =>
    Object.assign(db.settings.notifications, body.notifications) && db.settings,
};

function answer<T>(method: string, path: string, body: unknown): T {
  const { pathname, searchParams: query } = new URL(path, "http://sample.invalid/");
  const parts = pathname.slice(1, -1).split("/").map(decodeURIComponent);
  const matches = (route: string) => {
    const [verb, pattern] = route.split(" ");
    const wanted = pattern.slice(0, -1).split("/");
    return verb === method && wanted.length === parts.length && wanted.every((w, i) => w === ":id" || w === parts[i]);
  };
  const exact = `${method} ${parts.join("/")}/`; // "messages/recipients/" is not a message
  const route = found(exact in ROUTES ? exact : Object.keys(ROUTES).find(matches));
  const id = parts[route.split(" ")[1].split("/").indexOf(":id")] ?? "";
  // Copies in both directions: a screen must never share objects with the stored data.
  return structuredClone(ROUTES[route](id, { query, body: structuredClone((body ?? {}) as Body) })) as T;
}

export async function sampleGet<T>(path: string): Promise<T> {
  return answer<T>("GET", path, undefined);
}

export async function sampleSend<T>({ method, path, body }: { method: string; path: string; body?: unknown }): Promise<T> {
  return answer<T>(method, path, body);
}

/** Remembers the name and size only. The file itself never leaves the page. */
export async function sampleUpload(file: File): Promise<FileRef> {
  if (!/\.(pdf|png|jpe?g|docx|pptx)$/i.test(file.name)) {
    fail("file_type_not_allowed");
  }
  const ref = { id: newId("file"), name: file.name, size: file.size };
  files[ref.id] = ref;
  return ref;
}
