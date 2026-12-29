// Follows one application from the creation to the closure, and at each phase
// also tries the actions that must be refused.

import { form, login, request, startTestServer, stopTestServer } from "./helpers";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";

let student: string, otherStudent: string, lecturer: string, otherLecturer: string, staff: string;
let input: any;
let id: number;

// Academic year that is running now, starting in September.
const now = new Date();
const startYear = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
const arrival = `${startYear}-09-01`;
const examDate = `${startYear}-09-01`;
const today = now.toISOString().slice(0, 10);

const exam = (code: string) => ({
    foreign_course_code: code,
    foreign_course_title: "Databases",
    foreign_course_credits: 6,
    cafoscari_course_code: "CT0006",
    cafoscari_course_title: "Basi di dati",
    cafoscari_course_credits: 6
});

before(async () => {
    await startTestServer();
    student = await login("student2@taw.test");
    otherStudent = await login("student1@taw.test");
    lecturer = await login("lecturer1@taw.test");
    otherLecturer = await login("lecturer2@taw.test");
    staff = await login("staff1@taw.test");

    const institutions = (await request("GET", "/institutions", student)).body.institutions;
    const coordinators = (await request("GET", "/coordinators", student)).body.coordinators;
    input = {
        academic_year: `${startYear}/${startYear + 1}`,
        institution_id: institutions[0].institution_id,
        coordinator_id: coordinators.find((c: any) => c.last_name === "Verdi").coordinator_id,
        expected_period: "Full year",
        notes: "",
        exam_mappings: [exam("A1"), exam("A2")]
    };
});
after(stopTestServer);

const load = async () => (await request("GET", `/applications/${id}`, student)).body.application;
const current = (application: any) => application.learning_agreements.find((a: any) => a.is_current);
const setStatus = (token: string, body: object) => request("PATCH", `/applications/${id}`, token, body);
const decide = (token: string, laId: number, body: object) =>
    request("PATCH", `/learning-agreements/${laId}`, token, body);
const upload = (fields = {}, token = student) =>
    request("POST", `/applications/${id}/learning-agreements`, token, form(fields));

async function expectStatus(promise: Promise<any>, status: number) {
    const result = await promise;
    assert.equal(result.status, status, JSON.stringify(result.body));
    return result.body;
}

test("creation: wrong data is refused, correct data is saved", async () => {
    await expectStatus(request("POST", "/applications", staff, input), 403);
    await expectStatus(request("POST", "/applications", student, { ...input, exam_mappings: [] }), 400);
    await expectStatus(request("POST", "/applications", student, { ...input, academic_year: "2026/2030" }), 400);
    await expectStatus(request("POST", "/applications", student, { ...input, coordinator_id: 99999 }), 400);
    await expectStatus(request("POST", "/applications", student, { ...input, academic_year: "2020/2021" }), 409);

    const created = await request("POST", "/applications", student, input);
    assert.equal(created.status, 201);
    id = created.body.application.application_id;
    assert.equal(created.headers.get("location"), `/api/applications/${id}`);
    assert.equal(created.body.application.status, "Created");
    assert.equal(current(created.body.application).exam_mappings.length, 2);
});

test("an application can be edited and deleted only before sending it", async () => {
    await expectStatus(request("PUT", `/applications/${id}`, otherStudent, input), 404);
    const edited = await expectStatus(
        request("PUT", `/applications/${id}`, student, { ...input, exam_mappings: [exam("B1"), exam("B2"), exam("B3")] }),
        200
    );
    assert.equal(current(edited.application).exam_mappings.length, 3);

    const second = (await request("POST", "/applications", student, input)).body.application.application_id;
    await expectStatus(request("DELETE", `/applications/${second}`, otherStudent), 404);
    await expectStatus(request("DELETE", `/applications/${second}`, student), 204);
    await expectStatus(request("GET", `/applications/${second}`, student), 404);
});

test("first Learning Agreement: rejected, sent again and approved", async () => {
    const filesBefore = readdirSync(process.env.UPLOADS_DIR!).length;
    await expectStatus(request("POST", `/applications/${id}/learning-agreements`, student, form({}, "not a pdf")), 400);
    await expectStatus(
        request("POST", `/applications/${id}/learning-agreements`, student, form({}, "%PDF-" + "x".repeat(6 * 1024 * 1024))),
        413
    );
    await expectStatus(upload({}, otherStudent), 404);
    // The refused uploads left nothing on the disk.
    assert.equal(readdirSync(process.env.UPLOADS_DIR!).length, filesBefore);

    let application = (await expectStatus(upload(), 201)).application;
    assert.equal(application.status, "Waiting for Learning Agreement approval");
    await expectStatus(upload(), 409);
    await expectStatus(request("PUT", `/applications/${id}`, student, input), 409);
    await expectStatus(request("DELETE", `/applications/${id}`, student), 409);

    const first = current(application).la_id;
    await expectStatus(setStatus(staff, { status: "Pre-departure completed" }), 409);
    await expectStatus(decide(otherLecturer, first, { status: "Approved" }), 404);
    await expectStatus(decide(student, first, { status: "Approved" }), 403);
    await expectStatus(decide(lecturer, first, { status: "Rejected" }), 400); // no reason
    await expectStatus(decide(lecturer, first, { status: "Rejected", motivation: "Wrong exams" }), 200);

    application = (await expectStatus(upload({ exam_mappings: JSON.stringify([exam("C1"), exam("C2")]) }), 201)).application;
    assert.equal(application.learning_agreements.length, 2);
    assert.equal(current(application).version_number, 2);
    await expectStatus(decide(lecturer, first, { status: "Approved" }), 409); // old version
    await expectStatus(decide(lecturer, current(application).la_id, { status: "Approved" }), 200);
});

test("pre-departure and arrival", async () => {
    await expectStatus(setStatus(student, { status: "Pre-departure completed" }), 403);
    await expectStatus(setStatus(student, { status: "Mobility in progress", arrival_date: arrival }), 409);
    await expectStatus(setStatus(staff, { status: "Pre-departure completed" }), 200);

    await expectStatus(setStatus(student, { status: "Mobility in progress" }), 400);
    await expectStatus(setStatus(student, { status: "Mobility in progress", arrival_date: "2999-01-01" }), 400);
    await expectStatus(setStatus(student, { status: "Mobility in progress", arrival_date: "2020-01-01" }), 409);
    const { application } = await expectStatus(
        setStatus(student, { status: "Mobility in progress", arrival_date: arrival }), 200
    );
    assert.equal(application.arrival_date, arrival);
});

test("a rejected modification restores the previous exams and agreement", async () => {
    const original = current(await load());
    const fields = { exam_mappings: JSON.stringify([exam("D1")]), modification_description: "C1 was cancelled" };

    await expectStatus(upload({ exam_mappings: fields.exam_mappings }), 400); // no description
    let { application } = await expectStatus(upload(fields), 201);
    assert.equal(current(application).modification_description, "C1 was cancelled");
    assert.equal(current(application).exam_mappings.length, 1);

    // The mobility cannot end while the lecturer has not decided.
    await expectStatus(setStatus(student, { status: "Under exam recognition", departure_date: today }), 409);

    await expectStatus(decide(lecturer, current(application).la_id, { status: "Rejected", motivation: "Not equivalent" }), 200);
    application = await load();
    assert.equal(current(application).la_id, original.la_id);
    assert.deepEqual(current(application).exam_mappings, original.exam_mappings);

    // A second modification, this time approved.
    ({ application } = await expectStatus(
        upload({ ...fields, exam_mappings: JSON.stringify([exam("E1"), exam("E2")]) }), 201
    ));
    await expectStatus(decide(lecturer, current(application).la_id, { status: "Approved" }), 200);
    assert.equal(current(await load()).version_number, 4);
});

test("transcript, exams and closure", async () => {
    const send = (results: object[]) =>
        request("POST", `/applications/${id}/transcripts`, student, form({ results: JSON.stringify(results) }));
    const judge = (mappingId: number, body: object, token = lecturer) =>
        request("PATCH", `/exam-mappings/${mappingId}`, token, body);

    const [one, two] = current(await load()).exam_mappings.map((e: any) => e.mapping_id);
    const result = (mapping_id: number, grade = "28") => ({ mapping_id, grade, exam_date: examDate });

    await expectStatus(send([result(one), result(two)]), 409); // still abroad
    await expectStatus(setStatus(student, { status: "Under exam recognition", departure_date: today }), 200);
    await expectStatus(setStatus(staff, { status: "Closed" }), 409); // no transcript

    await expectStatus(send([result(one)]), 400); // one exam is missing
    await expectStatus(send([result(one), result(one)]), 400); // repeated
    await expectStatus(send([result(one), result(two, "31")]), 400);
    await expectStatus(send([result(one), result(two)]), 201);
    await expectStatus(send([result(one), result(two)]), 409); // waiting for the lecturer

    await expectStatus(judge(one, { recognition_status: "Approved" }, otherLecturer), 404);
    await expectStatus(judge(one, { recognition_status: "Approved" }), 200);
    await expectStatus(judge(one, { recognition_status: "Rejected", motivation: "x" }), 409);
    await expectStatus(judge(two, { recognition_status: "Rejected", motivation: "The grade is different" }), 200);
    await expectStatus(setStatus(staff, { status: "Closed" }), 409); // one exam rejected

    // Only the rejected exam is sent again.
    const { application } = await expectStatus(send([result(two, "30L")]), 201);
    assert.equal(application.transcripts.length, 2);
    await expectStatus(judge(two, { recognition_status: "Approved" }), 200);

    await expectStatus(setStatus(student, { status: "Closed" }), 403);
    assert.equal((await expectStatus(setStatus(staff, { status: "Closed" }), 200)).application.status, "Closed");
    await expectStatus(upload(), 409);
});

test("documents can be downloaded only by who can see the application", async () => {
    const application = await load();
    const documentId = application.transcripts[0].tof_id;

    const file = await request("GET", `/documents/${documentId}`, staff);
    assert.equal(file.status, 200);
    assert.ok(file.body.startsWith("%PDF-"));
    assert.match(file.headers.get("content-disposition")!, /transcript-v2\.pdf/);

    await expectStatus(request("GET", `/documents/${documentId}`, otherStudent), 404);
    await expectStatus(request("GET", `/documents/${documentId}`), 401);
});

test("the double click: only one of two identical requests succeeds", async () => {
    const { application } = (await request("POST", "/applications", student, input)).body;
    const url = `/applications/${application.application_id}/learning-agreements`;
    const answers = await Promise.all([
        request("POST", url, student, form()),
        request("POST", url, student, form())
    ]);
    assert.deepEqual(answers.map((a) => a.status).sort(), [201, 409]);
});
