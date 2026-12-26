import app from "./app";
import { initDatabase } from "./database/init";

// Docker (or the .env file) can change the port, otherwise we use 3000.
const PORT = Number(process.env.PORT) || 3000;

async function start(): Promise<void> {
    // The database must be ready before we accept requests.
    await initDatabase();

    app.listen(PORT, () => {
        console.log(`Server is running on http://localhost:${PORT}`);
    });
}

start().catch((error) => {
    console.error("The server could not start:", error);
    process.exit(1);
});
