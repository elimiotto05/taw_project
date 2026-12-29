// Things shared by the test files. The tests use their own database, which is
// deleted and created again every time, so our normal data is never touched.
// This file must be the first import: it changes the configuration before the
// application reads it.

import "dotenv/config";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { Client } from "pg";

const TEST_DATABASE = "taw_mobility_test";
process.env.DB_NAME = TEST_DATABASE;
process.env.UPLOADS_DIR = mkdtempSync(path.join(tmpdir(), "taw-uploads-"));

let server: Server;
let baseUrl: string;

export async function startTestServer(): Promise<void> {
    // A database cannot delete itself, so we connect to "postgres".
    const client = new Client({
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT),
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: "postgres"
    });
    await client.connect();
    await client.query(`DROP DATABASE IF EXISTS ${TEST_DATABASE}`);
    await client.query(`CREATE DATABASE ${TEST_DATABASE}`);
    await client.end();

    // Imported here, and not at the top, because the configuration above
    // must be ready first.
    const { default: app } = await import("../src/app");
    const { initDatabase } = await import("../src/database/init");
    await initDatabase();

    // Port 0 means "any free port".
    server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://localhost:${(server.address() as AddressInfo).port}/api`;
}

export async function stopTestServer(): Promise<void> {
    const { pool } = await import("../src/database/pool");
    server.close();
    await pool.end();
}

// Sends a request and returns status and JSON body. FormData (files) and
// normal objects (JSON) need different headers.
export async function request(method: string, url: string, token?: string, body?: unknown) {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    let content: any;
    if (body instanceof FormData) {
        content = body; // fetch adds the right Content-Type by itself
    } else if (body !== undefined) {
        headers["Content-Type"] = "application/json";
        content = JSON.stringify(body);
    }

    const response = await fetch(`${baseUrl}${url}`, { method, headers, body: content });
    const isJson = response.headers.get("content-type")?.includes("json");
    return {
        status: response.status,
        headers: response.headers,
        body: (isJson ? await response.json() : await response.text()) as any
    };
}

export async function login(email: string): Promise<string> {
    const result = await request("POST", "/auth/login", undefined, { email, password: "Password1!" });
    if (result.status !== 200) throw new Error(`Login failed for ${email}`);
    return result.body.token;
}

// Builds a form with a file, like the browser does.
export function form(fields: Record<string, string> = {}, content = "%PDF-1.4 test"): FormData {
    const data = new FormData();
    data.append("file", new Blob([content], { type: "application/pdf" }), "document.pdf");
    for (const [name, value] of Object.entries(fields)) data.append(name, value);
    return data;
}
