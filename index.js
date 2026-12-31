
import "dotenv/config";

import express from "express";
import cors from "cors";

import managerRoutes from "./routes/managerRoutes.js";
import customerRoutes from "./routes/customerRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";


const app = express();

app.use(
    cors({
        origin: process.env.FRONTEND_URL || "http://localhost:3000",
        credentials: true,
    })
);

app.use(express.json());

// Welcome route
app.get("/", (req, res) => {
    res.send("Welcome to CaterPro");
});

// Manager routes
app.use("/api/manager", managerRoutes);

// Customer routes
app.use("/api/customer", customerRoutes);

// Admin Routes
app.use("/api/admin", adminRoutes);

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});

export default app;
