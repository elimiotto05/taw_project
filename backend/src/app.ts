import express from "express";
import healthRoutes from "./routes/health.routes";
import authRoutes from "./routes/auth.routes";
import applicationRoutes from "./routes/application.routes";
import institutionRoutes from "./routes/institution.routes";
import coordinatorRoutes from "./routes/coordinator.routes";
import learningAgreementRoutes from "./routes/learning-agreement.routes";
import examMappingRoutes from "./routes/exam-mapping.routes";
import documentRoutes from "./routes/document.routes";
import { handleErrors, notFound } from "./middleware/error.middleware";

const app = express();

// Allows Express to read JSON request bodies.
app.use(express.json());

// API routes
// It means every endpoint inside health.routes.ts will start with /api
app.use("/api", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/applications", applicationRoutes);
app.use("/api/institutions", institutionRoutes);
app.use("/api/coordinators", coordinatorRoutes);
app.use("/api/learning-agreements", learningAgreementRoutes);
app.use("/api/exam-mappings", examMappingRoutes);
app.use("/api/documents", documentRoutes);

// These two must stay after the routes: Express runs middleware in order.
app.use(notFound);
app.use(handleErrors);

export default app;
