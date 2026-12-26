// Test data inserted the first time the backend starts.
// There is at least one application for every phase of the workflow, so
// during the exam each function can be tried without preparing data first.

import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { PoolClient } from "pg";

import { hashPassword } from "../services/password.service";
import { DATABASE_FILES_DIR, UPLOADS_DIR } from "../config/files";

// All the test accounts have the same password (it is written in README.txt).
const TEST_PASSWORD = "Password1!";

// The phases of an application, in the order they happen.
const PHASES = [
    "created",
    "waiting",
    "agreementApproved", // approved by the coordinator, the office must verify it
    "preDeparture",
    "inProgress",
    "recognition",
    "closed"
] as const;

type Phase = (typeof PHASES)[number];

type SeedApplication = {
    studentId: number;
    coordinatorId: number;
    institutionId: number;
    startYear: number;
    period: "First semester" | "Second semester" | "Full year";
    phase: Phase;
};

// Foreign course (code, title, credits) and matching Ca' Foscari course.
const COURSES = [
    ["CS301", "Machine Learning", 6, "CT0429", "Introduction to Machine Learning", 6],
    ["CS214", "Computer Networks", 6, "CT0142", "Web Applications and Technologies", 6]
];

export async function seedDatabase(client: PoolClient): Promise<void> {
    // The academic year starts in September. We compute it from today's date
    // so that the test data does not become old. getMonth() starts from 0.
    const today = new Date();
    const currentYear =
        today.getMonth() >= 8 ? today.getFullYear() : today.getFullYear() - 1;
    const previousYear = currentYear - 1;

    // Users
    const passwordHash = await hashPassword(TEST_PASSWORD);

    async function addUser(
        firstName: string,
        lastName: string,
        email: string
    ): Promise<number> {
        const result = await client.query(
            `INSERT INTO users (first_name, last_name, email, password)
             VALUES ($1, $2, $3, $4) RETURNING user_id`,
            [firstName, lastName, email, passwordHash]
        );
        return result.rows[0].user_id;
    }

    async function addStudent(
        firstName: string,
        lastName: string,
        email: string,
        matriculation: string,
        degree: string
    ): Promise<number> {
        const id = await addUser(firstName, lastName, email);
        await client.query("INSERT INTO student VALUES ($1, $2, $3)", [
            id,
            matriculation,
            degree
        ]);
        return id;
    }

    async function addCoordinator(
        firstName: string,
        lastName: string,
        email: string,
        department: string
    ): Promise<number> {
        const id = await addUser(firstName, lastName, email);
        await client.query("INSERT INTO academic_coordinator VALUES ($1, $2)", [
            id,
            department
        ]);
        return id;
    }

    const giulia = await addStudent("Giulia", "Rossi", "student1@taw.test", "900001", "Computer Science");
    const marco = await addStudent("Marco", "Bianchi", "student2@taw.test", "900002", "Data Science");
    const sara = await addStudent("Sara", "Conti", "student3@taw.test", "900003", "Computer Science");

    const verdi = await addCoordinator("Paolo", "Verdi", "lecturer1@taw.test", "Informatics");
    const neri = await addCoordinator("Anna", "Neri", "lecturer2@taw.test", "Statistics");

    const staff = await addUser("Luca", "Ferrari", "staff1@taw.test");
    await client.query("INSERT INTO overseas_staff VALUES ($1, $2)", [
        staff,
        "Overseas Office"
    ]);

    // Partner institutions
    async function addInstitution(
        name: string,
        country: string,
        city: string,
        active = true
    ): Promise<number> {
        const result = await client.query(
            `INSERT INTO host_institution (name, country, city, managed_by_staff, active)
             VALUES ($1, $2, $3, $4, $5) RETURNING institution_id`,
            [name, country, city, staff, active]
        );
        return result.rows[0].institution_id;
    }

    const peking = await addInstitution("Peking University", "China", "Beijing");
    const melbourne = await addInstitution("University of Melbourne", "Australia", "Melbourne");
    const singapore = await addInstitution("National University of Singapore", "Singapore", "Singapore");
    const berkeley = await addInstitution("University of California", "United States of America", "Berkeley");
    // Not active: students must not see this one in the list.
    await addInstitution("University of Cape Town", "South Africa", "Cape Town", false);

    // Mobility applications.
    // The two old ones refer to last year, which the academic year trigger
    // correctly refuses for new applications. We switch off only that trigger
    // and only while inserting them.
    await client.query(
        "ALTER TABLE mobility_application DISABLE TRIGGER academic_year_check_trigger"
    );
    await addApplication(client, {
        studentId: giulia, coordinatorId: verdi, institutionId: melbourne,
        startYear: previousYear, period: "First semester", phase: "recognition"
    });
    await addApplication(client, {
        studentId: marco, coordinatorId: neri, institutionId: berkeley,
        startYear: previousYear, period: "First semester", phase: "closed"
    });
    await client.query(
        "ALTER TABLE mobility_application ENABLE TRIGGER academic_year_check_trigger"
    );

    await addApplication(client, {
        studentId: giulia, coordinatorId: verdi, institutionId: peking,
        startYear: currentYear, period: "Second semester", phase: "created"
    });
    await addApplication(client, {
        studentId: marco, coordinatorId: verdi, institutionId: singapore,
        startYear: currentYear, period: "Second semester", phase: "waiting"
    });
    await addApplication(client, {
        studentId: marco, coordinatorId: neri, institutionId: melbourne,
        startYear: currentYear, period: "Second semester", phase: "agreementApproved"
    });
    await addApplication(client, {
        studentId: sara, coordinatorId: neri, institutionId: peking,
        startYear: currentYear, period: "Second semester", phase: "preDeparture"
    });
    await addApplication(client, {
        studentId: sara, coordinatorId: verdi, institutionId: berkeley,
        startYear: currentYear, period: "Full year", phase: "inProgress"
    });
}

// Creates one application and moves it forward until the requested phase.
// We go through all the steps, instead of inserting the final status directly,
// so the triggers check the test data like they check the data of real users.
async function addApplication(
    client: PoolClient,
    data: SeedApplication
): Promise<void> {
    const endYear = data.startYear + 1;

    // True when the application has to arrive at least to the given phase.
    const reaches = (phase: Phase): boolean =>
        PHASES.indexOf(data.phase) >= PHASES.indexOf(phase);

    const setStatus = (status: string) =>
        client.query(
            "UPDATE mobility_application SET status = $1 WHERE application_id = $2",
            [status, applicationId]
        );

    const inserted = await client.query(
        `INSERT INTO mobility_application
            (student_id, coordinator_id, institution_id, academic_year,
             expected_period, status, created_at)
         VALUES ($1, $2, $3, $4, $5, 'Created', $6)
         RETURNING application_id`,
        [
            data.studentId,
            data.coordinatorId,
            data.institutionId,
            `${data.startYear}/${endYear}`,
            data.period,
            `${data.startYear}-06-15 10:00:00`
        ]
    );
    const applicationId: number = inserted.rows[0].application_id;

    // First version of the Learning Agreement: exam mappings, still no file.
    const laId = await addDocument(client, applicationId, null, `${data.startYear}-06-15 10:00:00`);
    await client.query(
        "INSERT INTO learning_agreement (la_id, status) VALUES ($1, 'Draft')",
        [laId]
    );
    for (const course of COURSES) {
        await client.query(
            `INSERT INTO exam_mapping
                (la_id, foreign_course_code, foreign_course_title, foreign_course_credits,
                 cafoscari_course_code, cafoscari_course_title, cafoscari_course_credits)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [laId, ...course]
        );
    }

    // The student uploads the file.
    if (!reaches("waiting")) return;
    const laFile = await copySampleFile(`seed-learning-agreement-${laId}.pdf`);
    await client.query("UPDATE document SET file_path = $1 WHERE document_id = $2", [laFile, laId]);
    await client.query("UPDATE learning_agreement SET status = 'Pending' WHERE la_id = $1", [laId]);
    await setStatus("Waiting for Learning Agreement approval");

    // The coordinator approves it.
    if (!reaches("agreementApproved")) return;
    await client.query(
        "UPDATE learning_agreement SET status = 'Approved', decision_date = $1 WHERE la_id = $2",
        [`${data.startYear}-06-25`, laId]
    );

    // The office confirms the pre-departure phase.
    if (!reaches("preDeparture")) return;
    await setStatus("Pre-departure completed");

    // The student arrives. The date and the status must change together.
    if (!reaches("inProgress")) return;
    await client.query(
        `UPDATE mobility_application
         SET status = 'Mobility in progress', arrival_date = $1
         WHERE application_id = $2`,
        [`${data.startYear}-09-01`, applicationId]
    );

    // The student comes back, uploads the transcript and enters the results.
    if (!reaches("recognition")) return;
    await client.query(
        `UPDATE mobility_application
         SET status = 'Under exam recognition', departure_date = $1
         WHERE application_id = $2`,
        [`${endYear}-01-20`, applicationId]
    );
    const transcriptId = await addDocument(client, applicationId, null, `${endYear}-02-01 10:00:00`);
    const transcriptFile = await copySampleFile(`seed-transcript-${transcriptId}.pdf`);
    await client.query("UPDATE document SET file_path = $1 WHERE document_id = $2", [transcriptFile, transcriptId]);
    await client.query("INSERT INTO transcript_of_records VALUES ($1)", [transcriptId]);
    await client.query(
        `UPDATE exam_mapping
         SET grade = '28', exam_date = $1, recognition_status = 'Pending'
         WHERE la_id = $2`,
        [`${endYear}-01-10`, laId]
    );

    // The coordinator approves the exams and the office closes everything.
    if (!reaches("closed")) return;
    await client.query(
        `UPDATE exam_mapping
         SET recognition_status = 'Approved', recognition_decision_date = $1
         WHERE la_id = $2`,
        [`${endYear}-02-10`, laId]
    );
    await setStatus("Closed");
}

// Inserts version 1 of a document and returns its id.
async function addDocument(
    client: PoolClient,
    applicationId: number,
    filePath: string | null,
    uploadedAt: string
): Promise<number> {
    const result = await client.query(
        `INSERT INTO document
            (application_id, file_path, uploaded_at, version_number, is_current)
         VALUES ($1, $2, $3, 1, TRUE)
         RETURNING document_id`,
        [applicationId, filePath, uploadedAt]
    );
    return result.rows[0].document_id;
}

// Copies the sample PDF into the uploads folder, so also the documents of
// the test data can be downloaded. The database stores only the file name.
async function copySampleFile(fileName: string): Promise<string> {
    await mkdir(UPLOADS_DIR, { recursive: true });
    await copyFile(
        path.join(DATABASE_FILES_DIR, "sample-document.pdf"),
        path.join(UPLOADS_DIR, fileName)
    );
    return fileName;
}
