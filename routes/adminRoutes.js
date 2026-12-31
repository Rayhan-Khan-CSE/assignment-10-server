
import express from "express";
import connectDB from "../config/db.js";
import verifyAdmin from "../middleware/verifyAdmin.js";

const router = express.Router();

// GET ADMIN DASHBOARD STATISTICS
router.get("/dashboard", verifyAdmin, async (req, res) => {
  try {
    const db = await connectDB();

    // Get total customers
    const totalCustomers = await db
      .collection("user")
      .countDocuments({ role: "customer" });

    // Get total catering managers
    const totalManagers = await db
      .collection("user")
      .countDocuments({ role: "manager" });

    // Get total catering packages
    const totalPackages = await db
      .collection("cateringPackages")
      .countDocuments();

    // Get total bookings
    const totalBookings = await db
      .collection("bookings")
      .countDocuments();

    // Get total completed events
    const totalCompletedEvents = await db
      .collection("bookings")
      .countDocuments({ status: "Completed" });

    // Calculate total successful revenue
    const revenueResult = await db
      .collection("transactions")
      .aggregate([
        {
          $match: {
            status: "Success",
          },
        },
        {
          $group: {
            _id: null,
            totalRevenue: {
              $sum: { $toDouble: "$amount" },
            },
          },
        },
      ])
      .toArray();

    const totalRevenue = revenueResult[0]?.totalRevenue || 0;

    res.status(200).send({
      success: true,
      statistics: {
        totalCustomers,
        totalManagers,
        totalPackages,
        totalBookings,
        totalCompletedEvents,
        totalRevenue,
      },
    });
  } catch (error) {
    console.error("Admin Dashboard Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to load admin dashboard statistics",
    });
  }
});

export default router;
