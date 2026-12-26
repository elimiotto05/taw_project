"use strict";
// Tests of the API. They need an empty or already initialised database,
// configured in the .env file. Run them with: npm test
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const app_1 = __importDefault(require("../src/app"));
const init_1 = require("../src/database/init");
const pool_1 = require("../src/database/pool");
let server;
let baseUrl;
(0, node_test_1.before)(async () => {
    await (0, init_1.initDatabase)();
    // Port 0 means "any free port".
    server = app_1.default.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://localhost:${server.address().port}/api`;
});
(0, node_test_1.after)(async () => {
    server.close();
    await pool_1.pool.end();
});
async function login(email) {
    const response = await fetch(`${baseUrl}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: "Password1!" })
    });
    strict_1.default.equal(response.status, 200);
    return (await response.json()).token;
}
async function get(path, token) {
    const response = await fetch(`${baseUrl}${path}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    return { status: response.status, body: (await response.json()) };
}
(0, node_test_1.test)("wrong password is refused with 401", async () => {
    const response = await fetch(`${baseUrl}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "student1@taw.test", password: "wrong" })
    });
    strict_1.default.equal(response.status, 401);
});
(0, node_test_1.test)("missing or modified tokens receive 401 in JSON", async () => {
    strict_1.default.equal((await get("/applications")).status, 401);
    // Change the payload to become Staff, keeping the old signature.
    const [header, payload, signature] = (await login("student1@taw.test")).split(".");
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    data.role = "Staff";
    const fake = Buffer.from(JSON.stringify(data)).toString("base64url");
    const result = await get("/applications", `${header}.${fake}.${signature}`);
    strict_1.default.equal(result.status, 401);
    strict_1.default.ok(result.body.message);
});
(0, node_test_1.test)("each role sees the right applications", async () => {
    const student = await login("student1@taw.test");
    const lecturer = await login("lecturer1@taw.test");
    const staff = await login("staff1@taw.test");
    const studentList = (await get("/applications", student)).body.applications;
    const lecturerList = (await get("/applications", lecturer)).body.applications;
    const staffList = (await get("/applications", staff)).body.applications;
    strict_1.default.ok(studentList.length > 0);
    strict_1.default.ok(studentList.every((a) => a.student_last_name === "Rossi"));
    strict_1.default.ok(lecturerList.length > 0);
    strict_1.default.ok(lecturerList.every((a) => a.coordinator_last_name === "Verdi"));
    const total = await pool_1.pool.query("SELECT COUNT(*)::int AS n FROM mobility_application");
    strict_1.default.equal(staffList.length, total.rows[0].n);
});
(0, node_test_1.test)("a student cannot open the application of another student", async () => {
    const owner = await login("student1@taw.test");
    const other = await login("student2@taw.test");
    const id = (await get("/applications", owner)).body.applications[0].application_id;
    const allowed = await get(`/applications/${id}`, owner);
    strict_1.default.equal(allowed.status, 200);
    strict_1.default.equal(allowed.body.application.learning_agreements[0].exam_mappings.length, 2);
    strict_1.default.equal((await get(`/applications/${id}`, other)).status, 404);
    strict_1.default.equal((await get("/applications/abc", owner)).status, 400);
});
(0, node_test_1.test)("inactive institutions are not in the list", async () => {
    const token = await login("student1@taw.test");
    const names = (await get("/institutions", token)).body.institutions.map((i) => i.name);
    strict_1.default.ok(names.includes("Peking University"));
    strict_1.default.ok(!names.includes("University of Cape Town"));
});
(0, node_test_1.test)("the database refuses to close an application without a transcript", async () => {
    // We change the data inside a transaction and then cancel it.
    const client = await pool_1.pool.connect();
    try {
        await client.query("BEGIN");
        const row = await client.query("SELECT application_id FROM mobility_application WHERE status = 'Under exam recognition' LIMIT 1");
        const id = row.rows[0].application_id;
        await client.query(`DELETE FROM transcript_of_records WHERE tof_id IN
             (SELECT document_id FROM document WHERE application_id = $1)`, [id]);
        await strict_1.default.rejects(client.query("UPDATE mobility_application SET status = 'Closed' WHERE application_id = $1", [id]), /Transcript of records not uploaded/);
    }
    finally {
        await client.query("ROLLBACK");
        client.release();
    }
});
