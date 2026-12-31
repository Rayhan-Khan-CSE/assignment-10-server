
import express from "express";

import connectDB from "../config/db.js";
import verifyCustomer from "../middleware/verifyCustomer.js";

const router = express.Router();

// =====================================
// CUSTOMER DASHBOARD OVERVIEW
// =====================================

router.get("/dashboard", verifyCustomer, async (req, res) => {
    try {
        const db = await connectDB();

        // Logged-in customer ID
        const customerId = req.user.id;

        const bookingsCollection = db.collection("bookings");
        const transactionsCollection = db.collection("transactions");

        // 1. Total Bookings
        const totalBookings = await bookingsCollection.countDocuments({
            customerId,
        });

        // 2. Pending Requests
        const pendingRequests = await bookingsCollection.countDocuments({
            customerId,
            status: "Pending",
        });

        // 3. Confirmed Bookings
        const confirmedBookings = await bookingsCollection.countDocuments({
            customerId,
            status: {
                $in: [
                    "Confirmed",
                    "Preparation",
                    "In Progress",
                ],
            },
        });

        // 4. Completed Events
        const completedEvents = await bookingsCollection.countDocuments({
            customerId,
            status: "Completed",
        });

        // 5. Total Amount Paid
        const paymentResult = await transactionsCollection.aggregate([
            {
                $match: {
                    customerId,
                    status: "Success",
                },
            },
            {
                $group: {
                    _id: null,
                    totalPaid: {
                        $sum: "$amount",
                    },
                },
            },
        ]).toArray();

        const totalAmountPaid =
            paymentResult[0]?.totalPaid || 0;

        // 6. Recent Bookings
        const recentBookings = await bookingsCollection
            .find({ customerId })
            .sort({ createdAt: -1 })
            .limit(5)
            .toArray();

        // Send dashboard data
        res.status(200).send({
            success: true,

            stats: {
                totalBookings,
                pendingRequests,
                confirmedBookings,
                completedEvents,
                totalAmountPaid,
            },

            recentBookings,
        });

    } catch (error) {
        console.error("Customer Dashboard Error:", error);

        res.status(500).send({
            success: false,
            message: "Failed to load customer dashboard",
        });
    }
});

// =====================================
// GET AVAILABLE CATERING PACKAGES
// =====================================

router.get("/packages", verifyCustomer, async (req, res) => {
    try {
        const db = await connectDB();

        const packages = await db
            .collection("cateringPackages")
            .find({
                isAvailable: { $ne: false },
                status: { $ne: "Inactive" },
            })
            .sort({ createdAt: -1 })
            .toArray();

        res.status(200).send({
            success: true,
            packages,
        });

    } catch (error) {
        console.error("Customer Packages Error:", error);

        res.status(500).send({
            success: false,
            message: "Failed to load catering packages",
        });
    }
});

export default router;
