// Tests of the API. They need an empty or already initialised database,
// configured in the .env file. Run them with: npm test

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

import app from "../src/app";
import { initDatabase } from "../src/database/init";
import { pool } from "../src/database/pool";

let server: Server;
let baseUrl: string;

before(async () => {
    await initDatabase();
    // Port 0 means "any free port".
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://localhost:${(server.address() as AddressInfo).port}/api`;
});

after(async () => {
    server.close();
    await pool.end();
});

async function login(email: string): Promise<string> {
    const response = await fetch(`${baseUrl}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: "Password1!" })
    });
    assert.equal(response.status, 200);
    return ((await response.json()) as any).token;
}

async function get(path: string, token?: string) {
    const response = await fetch(`${baseUrl}${path}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    return { status: response.status, body: (await response.json()) as any };
}

test("wrong password is refused with 401", async () => {
    const response = await fetch(`${baseUrl}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "student1@taw.test", password: "wrong" })
    });
    assert.equal(response.status, 401);
});

test("missing or modified tokens receive 401 in JSON", async () => {
    assert.equal((await get("/applications")).status, 401);

    // Change the payload to become Staff, keeping the old signature.
    const [header, payload, signature] = (await login("student1@taw.test")).split(".");
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    data.role = "Staff";
    const fake = Buffer.from(JSON.stringify(data)).toString("base64url");
    const result = await get("/applications", `${header}.${fake}.${signature}`);
    assert.equal(result.status, 401);
    assert.ok(result.body.message);
});

test("each role sees the right applications", async () => {
    const student = await login("student1@taw.test");
    const lecturer = await login("lecturer1@taw.test");
    const staff = await login("staff1@taw.test");

    const studentList = (await get("/applications", student)).body.applications;
    const lecturerList = (await get("/applications", lecturer)).body.applications;
    const staffList = (await get("/applications", staff)).body.applications;

    assert.ok(studentList.length > 0);
    assert.ok(studentList.every((a: any) => a.student_last_name === "Rossi"));
    assert.ok(lecturerList.length > 0);
    assert.ok(lecturerList.every((a: any) => a.coordinator_last_name === "Verdi"));

    const total = await pool.query("SELECT COUNT(*)::int AS n FROM mobility_application");
    assert.equal(staffList.length, total.rows[0].n);
});

test("a student cannot open the application of another student", async () => {
    const owner = await login("student1@taw.test");
    const other = await login("student2@taw.test");
    const id = (await get("/applications", owner)).body.applications[0].application_id;

    const allowed = await get(`/applications/${id}`, owner);
    assert.equal(allowed.status, 200);
    assert.equal(allowed.body.application.learning_agreements[0].exam_mappings.length, 2);

    assert.equal((await get(`/applications/${id}`, other)).status, 404);
    assert.equal((await get("/applications/abc", owner)).status, 400);
});

test("inactive institutions are not in the list", async () => {
    const token = await login("student1@taw.test");
    const names = (await get("/institutions", token)).body.institutions.map((i: any) => i.name);
    assert.ok(names.includes("Peking University"));
    assert.ok(!names.includes("University of Cape Town"));
});

test("the database refuses to close an application without a transcript", async () => {
    // We change the data inside a transaction and then cancel it.
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const row = await client.query(
            "SELECT application_id FROM mobility_application WHERE status = 'Under exam recognition' LIMIT 1"
        );
        const id = row.rows[0].application_id;
        await client.query(
            `DELETE FROM transcript_of_records WHERE tof_id IN
             (SELECT document_id FROM document WHERE application_id = $1)`,
            [id]
        );
        await assert.rejects(
            client.query("UPDATE mobility_application SET status = 'Closed' WHERE application_id = $1", [id]),
            /Transcript of records not uploaded/
        );
    } finally {
        await client.query("ROLLBACK");
        client.release();
    }
});
