
import express from "express";
import connectDB from "../config/db.js";
import verifyManager from "../middleware/verifyManager.js";

const router = express.Router();

router.get("/dashboard", verifyManager, async (req, res) => {
  try {
    const db = await connectDB();

    // Logged-in manager ID
    const managerId = req.user.id;

    const packages = db.collection("cateringPackages");
    const bookings = db.collection("bookings");
    const transactions = db.collection("transactions");

    // 1. Total catering packages
    const totalPackages = await packages.countDocuments({
      managerId: managerId,
    });

    // 2. Total booking requests
    const totalBookings = await bookings.countDocuments({
      managerId: managerId,
    });

    // 3. Confirmed bookings
    const confirmedBookings = await bookings.countDocuments({
      managerId: managerId,
      status: {
        $in: ["Confirmed", "Preparation", "In Progress"],
      },
    });

    // 4. Completed events
    const completedEvents = await bookings.countDocuments({
      managerId: managerId,
      status: "Completed",
    });

    // 5. Completed events awaiting payment
    const awaitingPayment = await bookings.countDocuments({
      managerId: managerId,
      status: "Completed",
      paymentStatus: { $ne: "Paid" },
    });

    // 6. Total booking revenue
    const revenueResult = await bookings
      .aggregate([
        {
          $match: {
            managerId: managerId,
          },
        },
        {
          $group: {
            _id: null,
            totalRevenue: {
              $sum: "$totalAmount",
            },
          },
        },
      ])
      .toArray();

    const totalRevenue = revenueResult[0]?.totalRevenue || 0;

    // 7. Successful transactions
    const successfulTransactions = await transactions.countDocuments({
      managerId: managerId,
      status: "Success",
    });

    // 8. Total revenue actually received
    const receivedResult = await transactions
      .aggregate([
        {
          $match: {
            managerId: managerId,
            status: "Success",
          },
        },
        {
          $group: {
            _id: null,
            totalReceived: {
              $sum: "$amount",
            },
          },
        },
      ])
      .toArray();

    const totalRevenueReceived =
      receivedResult[0]?.totalReceived || 0;

    // 9. Recent booking requests
    const recentBookings = await bookings
      .find(
        {
          managerId: managerId,
        },
        {
          projection: {
            customerName: 1,
            packageName: 1,
            eventDate: 1,
            totalAmount: 1,
            status: 1,
          },
        }
      )
      .sort({ createdAt: -1 })
      .limit(5)
      .toArray();

    // Send dashboard data
    res.status(200).send({
      success: true,

      stats: {
        totalPackages,
        totalBookings,
        confirmedBookings,
        completedEvents,
        totalRevenue,
        awaitingPayment,
        totalRevenueReceived,
        successfulTransactions,
      },

      recentBookings,
    });
  } catch (error) {
    console.error("Manager Dashboard Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to load dashboard data",
    });
  }
});

export default router;
