// Checks on the data received from the client. The frontend will check the
// forms too, but the backend can never trust it: anybody can send a request
// without using our website.

import { HttpError } from "../errors/http-error";

const EXPECTED_PERIODS = ["First semester", "Second semester", "Full year"];

export type ExamMappingInput = {
    foreign_course_code: string;
    foreign_course_title: string;
    foreign_course_credits: number;
    cafoscari_course_code: string;
    cafoscari_course_title: string;
    cafoscari_course_credits: number;
};

export type ApplicationInput = {
    academic_year: string;
    institution_id: number;
    coordinator_id: number;
    expected_period: string;
    notes: string | null;
    exam_mappings: ExamMappingInput[];
};

export type ExamResultInput = {
    mapping_id: number;
    grade: string;
    exam_date: string;
};

// Ids arrive as text in the URL and as numbers in the JSON.
// 2147483647 is the largest INT in PostgreSQL.
export function parseId(value: unknown, name = "id"): number {
    const id = Number(value);
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) {
        throw new HttpError(400, `The ${name} is not valid.`);
    }
    return id;
}

// Returns the text without spaces at the beginning and at the end.
export function parseText(value: unknown, name: string, maxLength: number): string {
    if (typeof value !== "string" || value.trim() === "") {
        throw new HttpError(400, `Please enter the ${name}.`);
    }
    const text = value.trim();
    if (text.length > maxLength) {
        throw new HttpError(400, `The ${name} can have at most ${maxLength} characters.`);
    }
    return text;
}

// Accepts only real dates that are not in the future, like 2026-09-01.
export function parsePastDate(value: unknown, name: string): string {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new HttpError(400, `The ${name} must have the format YYYY-MM-DD.`);
    }

    // JavaScript transforms 2026-02-31 into 3 March: if the date changes
    // after the conversion, it did not exist.
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
        throw new HttpError(400, `The ${name} does not exist in the calendar.`);
    }
    if (date.getTime() > Date.now()) {
        throw new HttpError(400, `The ${name} cannot be in the future.`);
    }
    return value;
}

function parseCredits(value: unknown): number {
    const credits = Number(value);
    if (!Number.isInteger(credits) || credits < 1 || credits > 18) {
        throw new HttpError(400, "The credits must be a whole number between 1 and 18.");
    }
    return credits;
}

export function parseExamMappings(value: unknown): ExamMappingInput[] {
    if (!Array.isArray(value) || value.length === 0) {
        throw new HttpError(400, "Please add at least one exam.");
    }

    return value.map((exam) => ({
        foreign_course_code: parseText(exam?.foreign_course_code, "foreign course code", 50),
        foreign_course_title: parseText(exam?.foreign_course_title, "foreign course title", 150),
        foreign_course_credits: parseCredits(exam?.foreign_course_credits),
        cafoscari_course_code: parseText(exam?.cafoscari_course_code, "Ca' Foscari course code", 50),
        cafoscari_course_title: parseText(exam?.cafoscari_course_title, "Ca' Foscari course title", 150),
        cafoscari_course_credits: parseCredits(exam?.cafoscari_course_credits)
    }));
}

export function parseApplication(body: any): ApplicationInput {
    const academicYear = parseText(body?.academic_year, "academic year", 9);
    const years = /^(\d{4})\/(\d{4})$/.exec(academicYear);
    if (!years || Number(years[2]) !== Number(years[1]) + 1) {
        throw new HttpError(400, "The academic year must be like 2026/2027.");
    }

    if (!EXPECTED_PERIODS.includes(body.expected_period)) {
        throw new HttpError(400, `The expected period must be one of: ${EXPECTED_PERIODS.join(", ")}.`);
    }

    return {
        academic_year: academicYear,
        institution_id: parseId(body.institution_id, "host institution"),
        coordinator_id: parseId(body.coordinator_id, "referent lecturer"),
        expected_period: body.expected_period,
        // The notes are optional.
        notes: body.notes ? parseText(body.notes, "notes", 500) : null,
        exam_mappings: parseExamMappings(body.exam_mappings)
    };
}

export function parseExamResults(value: unknown): ExamResultInput[] {
    if (!Array.isArray(value) || value.length === 0) {
        throw new HttpError(400, "Please enter the results of the exams.");
    }

    return value.map((result) => {
        const grade = String(result?.grade ?? "").trim();
        if (!/^([1-9]|[12][0-9]|30|30L)$/.test(grade)) {
            throw new HttpError(400, "Each grade must be a number from 1 to 30, or 30L.");
        }
        return {
            mapping_id: parseId(result?.mapping_id, "exam"),
            grade,
            exam_date: parsePastDate(result?.exam_date, "exam date")
        };
    });
}

// In a multipart request all the fields are text, so a list arrives as a JSON
// string and we have to convert it.
export function parseJsonField(value: unknown, name: string): unknown {
    if (typeof value !== "string") {
        throw new HttpError(400, `The field ${name} is missing.`);
    }
    try {
        return JSON.parse(value);
    } catch {
        throw new HttpError(400, `The field ${name} is not valid JSON.`);
    }
}

// The decision of the lecturer, used both for agreements and for exams.
export function parseDecision(status: unknown, motivation: unknown) {
    if (status !== "Approved" && status !== "Rejected") {
        throw new HttpError(400, "The decision must be Approved or Rejected.");
    }
    return {
        status: status as "Approved" | "Rejected",
        // The reason is needed only when something is rejected.
        motivation: status === "Rejected" ? parseText(motivation, "reason for the rejection", 500) : null
    };
}
