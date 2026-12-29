import type { PoolClient } from "pg";

import { withTransaction } from "../database/transaction";
import { HttpError } from "../errors/http-error";
import {
    deleteApplicationRows,
    findApplicationById,
    insertApplication,
    lockApplication,
    updateApplicationDetails,
    updateApplicationStatus,
    type LockedApplication
} from "../repositories/application.repository";
import {
    deleteMappings,
    findCurrentAgreement,
    insertAgreement,
    insertMappings
} from "../repositories/document.repository";
import type { AuthUser, UserRole } from "../types/user";
import { parsePastDate, type ApplicationInput } from "../validation/application.validation";

export async function getApplication(applicationId: number, user: AuthUser) {
    const application = await findApplicationById(applicationId, user.id, user.role);

    // We answer 404 also when the application belongs to someone else, so
    // nobody can discover which ids exist by trying different numbers.
    if (!application) {
        throw new HttpError(404, "Application not found.");
    }
    return application;
}

// Same rule, but inside a transaction and locking the row.
export async function requireApplication(
    client: PoolClient,
    applicationId: number,
    user: AuthUser
): Promise<LockedApplication> {
    const application = await lockApplication(client, applicationId, user);
    if (!application) {
        throw new HttpError(404, "Application not found.");
    }
    return application;
}

export function createApplication(data: ApplicationInput, user: AuthUser): Promise<number> {
    return withTransaction(async (client) => {
        // The student id comes from the token and not from the request, so
        // nobody can create an application in the name of someone else.
        const applicationId = await insertApplication(client, user.id, data);

        // The mappings belong to a Learning Agreement: we create a draft
        // that will receive its file later.
        await insertAgreement(client, applicationId, {
            fileName: null,
            status: "Draft",
            description: null,
            mappings: data.exam_mappings
        });
        return applicationId;
    });
}

export function replaceApplication(
    applicationId: number,
    data: ApplicationInput,
    user: AuthUser
): Promise<void> {
    return withTransaction(async (client) => {
        const application = await requireApplication(client, applicationId, user);
        if (application.status !== "Created") {
            throw new HttpError(409, "The application was already sent and cannot be edited.");
        }

        await updateApplicationDetails(client, applicationId, data);

        const draft = await findCurrentAgreement(client, applicationId);
        await deleteMappings(client, draft!.la_id);
        await insertMappings(client, draft!.la_id, data.exam_mappings);
    });
}

export function deleteApplication(applicationId: number, user: AuthUser): Promise<void> {
    return withTransaction(async (client) => {
        const application = await requireApplication(client, applicationId, user);
        if (application.status !== "Created") {
            throw new HttpError(409, "The application was already sent and cannot be deleted.");
        }
        await deleteApplicationRows(client, applicationId);
    });
}

// The changes of status that a person can ask for: from which status they
// start and who can do them. "Waiting for Learning Agreement approval" is not
// here because it happens automatically when the file is uploaded.
const TRANSITIONS: Record<string, { from: string; role: UserRole }> = {
    "Pre-departure completed": { from: "Waiting for Learning Agreement approval", role: "Staff" },
    "Mobility in progress": { from: "Pre-departure completed", role: "Student" },
    "Under exam recognition": { from: "Mobility in progress", role: "Student" },
    "Closed": { from: "Under exam recognition", role: "Staff" }
};

export function changeApplicationStatus(
    applicationId: number,
    body: { status?: unknown; arrival_date?: unknown; departure_date?: unknown },
    user: AuthUser
): Promise<void> {
    const status = String(body.status);

    // Object.hasOwn avoids surprises with names like "constructor", which
    // exist in every JavaScript object.
    if (!Object.hasOwn(TRANSITIONS, status)) {
        throw new HttpError(400, "The requested status is not valid.");
    }
    const transition = TRANSITIONS[status];
    if (transition.role !== user.role) {
        throw new HttpError(403, "You do not have permission to make this change.");
    }

    const arrivalDate =
        status === "Mobility in progress" ? parsePastDate(body.arrival_date, "arrival date") : null;
    const departureDate =
        status === "Under exam recognition" ? parsePastDate(body.departure_date, "departure date") : null;

    return withTransaction(async (client) => {
        const application = await requireApplication(client, applicationId, user);
        if (application.status !== transition.from) {
            throw new HttpError(
                409,
                `An application in status "${application.status}" cannot become "${status}".`
            );
        }

        // During mobility there can be a modification without an answer. If
        // the student ended the mobility now, there would be no approved list
        // of exams to work on.
        if (status === "Under exam recognition") {
            const agreement = await findCurrentAgreement(client, applicationId);
            if (agreement?.status !== "Approved") {
                throw new HttpError(409, "Wait for the lecturer's decision on the modified Learning Agreement.");
            }
        }

        // The other conditions (approved agreement, transcript, approved
        // exams, dates inside the period) are checked by the triggers.
        await updateApplicationStatus(client, applicationId, status, arrivalDate, departureDate);
    });
}
