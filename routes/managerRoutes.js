
import express from "express";
import { ObjectId } from "mongodb";

import connectDB from "../config/db.js";
import verifyManager from "../middleware/verifyManager.js";

const router = express.Router();

// =====================================
// MANAGER DASHBOARD
// =====================================

router.get("/dashboard", verifyManager, async (req, res) => {
  try {
    const db = await connectDB();

    const managerId = req.user.id;

    const packages = db.collection("cateringPackages");
    const bookings = db.collection("bookings");
    const transactions = db.collection("transactions");

    const totalPackages = await packages.countDocuments({ managerId });

    const totalBookings = await bookings.countDocuments({ managerId });

    const confirmedBookings = await bookings.countDocuments({
      managerId,
      status: {
        $in: ["Confirmed", "Preparation", "In Progress"],
      },
    });

    const completedEvents = await bookings.countDocuments({
      managerId,
      status: "Completed",
    });

    const awaitingPayment = await bookings.countDocuments({
      managerId,
      status: "Completed",
      paymentStatus: { $ne: "Paid" },
    });

    const successfulTransactions = await transactions.countDocuments({
      managerId,
      status: "Success",
    });

    const receivedResult = await transactions.aggregate([
      {
        $match: {
          managerId,
          status: "Success",
        },
      },
      {
        $group: {
          _id: null,
          totalReceived: { $sum: "$amount" },
        },
      },
    ]).toArray();

    const totalRevenueReceived =
      receivedResult[0]?.totalReceived || 0;

    const recentBookings = await bookings.find(
      { managerId },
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

    res.status(200).send({
      success: true,
      stats: {
        totalPackages,
        totalBookings,
        confirmedBookings,
        completedEvents,
        totalRevenue: totalRevenueReceived,
        totalBookingValue: (await bookings.aggregate([{ $match: { managerId } }, { $group: { _id: null, total: { $sum: "$totalAmount" } } }]).toArray())[0]?.total || 0,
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

// =====================================
// GET ALL PACKAGES OF LOGGED-IN MANAGER
// =====================================

router.get("/packages", verifyManager, async (req, res) => {
  try {
    const db = await connectDB();

    const managerId = req.user.id;

    const packages = await db.collection("cateringPackages")
      .find({ managerId })
      .sort({ createdAt: -1 })
      .toArray();

    res.status(200).send({
      success: true,
      packages,
    });
  } catch (error) {
    console.error("Get Manager Packages Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to load catering packages",
    });
  }
});

// =====================================
// CREATE NEW PACKAGE
// =====================================

router.post("/packages", verifyManager, async (req, res) => {
  try {
    const db = await connectDB();

    const managerId = req.user.id;

    const {
      packageName,
      description,
      category,
      image,
      pricePerPerson,
      minGuestCount,
      additionalInfo,
      isAvailable,
      menuItems,
    } = req.body;

    // Validate required fields
    if (
      !packageName?.trim() ||
      !description?.trim() ||
      !category ||
      !pricePerPerson ||
      !minGuestCount ||
      !Array.isArray(menuItems) ||
      menuItems.length === 0
    ) {
      return res.status(400).send({
        success: false,
        message: "Please provide all required package information and menu items",
      });
    }

    if (
      !Number.isFinite(Number(pricePerPerson)) ||
      Number(pricePerPerson) <= 0 ||
      !Number.isInteger(Number(minGuestCount)) ||
      Number(minGuestCount) <= 0
    ) {
      return res.status(400).send({
        success: false,
        message: "Please provide a valid price and minimum guest count",
      });
    }

    // Validate menu items
    const validMenuItems = menuItems.every(
      (item) =>
        item.itemName?.trim() &&
        item.description?.trim() &&
        item.category
    );

    if (!validMenuItems) {
      return res.status(400).send({
        success: false,
        message: "Every menu item must have a name, description and category",
      });
    }

    const newPackage = {
      managerId,

      packageName: packageName.trim(),
      description: description.trim(),
      category,
      image: image || "",

      pricePerPerson: Number(pricePerPerson),
      minGuestCount: Number(minGuestCount),

      additionalInfo: additionalInfo || "",
      isAvailable: isAvailable !== false,

      menuItems: menuItems.map((item) => ({
        itemName: item.itemName.trim(),
        image: item.image || "",
        description: item.description.trim(),
        category: item.category,
      })),

      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await db.collection("cateringPackages")
      .insertOne(newPackage);

    res.status(201).send({
      success: true,
      message: "Catering package created successfully",
      package: {
        ...newPackage,
        _id: result.insertedId,
      },
    });
  } catch (error) {
    console.error("Create Package Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to create catering package",
    });
  }
});

// =====================================
// UPDATE PACKAGE
// =====================================

router.patch("/packages/:id", verifyManager, async (req, res) => {
  try {
    const db = await connectDB();

    const managerId = req.user.id;
    const packageId = req.params.id;

    if (!ObjectId.isValid(packageId)) {
      return res.status(400).send({
        success: false,
        message: "Invalid package ID",
      });
    }

    const packages = db.collection("cateringPackages");

    // Check that package belongs to logged-in manager
    const existingPackage = await packages.findOne({
      _id: new ObjectId(packageId),
      managerId,
    });

    if (!existingPackage) {
      return res.status(404).send({
        success: false,
        message: "Package not found or you do not own this package",
      });
    }

    const {
      packageName,
      description,
      category,
      image,
      pricePerPerson,
      minGuestCount,
      additionalInfo,
      isAvailable,
      menuItems,
    } = req.body;

    if (
      !packageName?.trim() ||
      !description?.trim() ||
      !category ||
      !Number.isFinite(Number(pricePerPerson)) ||
      Number(pricePerPerson) <= 0 ||
      !Number.isInteger(Number(minGuestCount)) ||
      Number(minGuestCount) <= 0 ||
      !Array.isArray(menuItems) ||
      menuItems.length === 0
    ) {
      return res.status(400).send({
        success: false,
        message: "Please provide valid package information and menu items",
      });
    }

    const validMenuItems = menuItems.every(
      (item) =>
        item.itemName?.trim() &&
        item.description?.trim() &&
        item.category
    );

    if (!validMenuItems) {
      return res.status(400).send({
        success: false,
        message: "Please check your menu item information",
      });
    }

    const updatedData = {
      packageName: packageName.trim(),
      description: description.trim(),
      category,
      image: image || "",

      pricePerPerson: Number(pricePerPerson),
      minGuestCount: Number(minGuestCount),

      additionalInfo: additionalInfo || "",
      isAvailable: isAvailable !== false,

      menuItems: menuItems.map((item) => ({
        itemName: item.itemName.trim(),
        image: item.image || "",
        description: item.description.trim(),
        category: item.category,
      })),

      updatedAt: new Date(),
    };

    await packages.updateOne(
      {
        _id: new ObjectId(packageId),
        managerId,
      },
      {
        $set: updatedData,
      }
    );

    const updatedPackage = await packages.findOne({
      _id: new ObjectId(packageId),
      managerId,
    });

    res.status(200).send({
      success: true,
      message: "Catering package updated successfully",
      package: updatedPackage,
    });
  } catch (error) {
    console.error("Update Package Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to update catering package",
    });
  }
});

// =====================================
// DELETE PACKAGE
// =====================================

router.delete("/packages/:id", verifyManager, async (req, res) => {
  try {
    const db = await connectDB();

    const managerId = req.user.id;
    const packageId = req.params.id;

    if (!ObjectId.isValid(packageId)) {
      return res.status(400).send({
        success: false,
        message: "Invalid package ID",
      });
    }

    const packages = db.collection("cateringPackages");
    const bookings = db.collection("bookings");

    const packageObjectId = new ObjectId(packageId);

    // Check package ownership
    const existingPackage = await packages.findOne({
      _id: packageObjectId,
      managerId,
    });

    if (!existingPackage) {
      return res.status(404).send({
        success: false,
        message: "Package not found or you do not own this package",
      });
    }

    // Check if any booking references this package
    // Supports packageId or cateringPackageId stored as string/ObjectId.
    const bookingExists = await bookings.findOne({
      managerId,
      $or: [
        { packageId: packageId },
        { packageId: packageObjectId },
        { cateringPackageId: packageId },
        { cateringPackageId: packageObjectId },
      ],
    });

    if (bookingExists) {
      return res.status(409).send({
        success: false,
        message:
          "This package has booking records and cannot be deleted. You can mark it as unavailable instead.",
      });
    }

    await packages.deleteOne({
      _id: packageObjectId,
      managerId,
    });

    res.status(200).send({
      success: true,
      message: "Catering package deleted successfully",
    });
  } catch (error) {
    console.error("Delete Package Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to delete catering package",
    });
  }
});


// =====================================
// GET ALL BOOKING REQUESTS
// =====================================

router.get("/bookings", verifyManager, async (req, res) => {
  try {
    const db = await connectDB();
    const managerId = req.user.id;

    const bookings = await db.collection("bookings")
      .find({ managerId })
      .sort({ createdAt: -1 })
      .toArray();

    res.status(200).send({
      success: true,
      bookings,
    });
  } catch (error) {
    console.error("Get Manager Bookings Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to load booking requests",
    });
  }
});


// =====================================
// ACCEPT OR REJECT BOOKING REQUEST
// =====================================

router.patch("/bookings/:id/status", verifyManager, async (req, res) => {
  try {
    const db = await connectDB();

    const managerId = req.user.id;
    const bookingId = req.params.id;
    const { status } = req.body;

    // Validate booking ID
    if (!ObjectId.isValid(bookingId)) {
      return res.status(400).send({
        success: false,
        message: "Invalid booking ID",
      });
    }

    // Only Confirmed or Rejected status is allowed
    if (!["Confirmed", "Rejected"].includes(status)) {
      return res.status(400).send({
        success: false,
        message: "Invalid booking status",
      });
    }

    const bookings = db.collection("bookings");

    // Find booking belonging to this manager
    const existingBooking = await bookings.findOne({
      _id: new ObjectId(bookingId),
      managerId,
    });

    if (!existingBooking) {
      return res.status(404).send({
        success: false,
        message: "Booking not found",
      });
    }

    // Only pending requests can be accepted or rejected
    if (existingBooking.status !== "Pending") {
      return res.status(400).send({
        success: false,
        message: "This booking has already been processed",
      });
    }

    // Update booking status
    await bookings.updateOne(
      {
        _id: new ObjectId(bookingId),
        managerId,
        status: "Pending",
      },
      {
        $set: {
          status,
          updatedAt: new Date(),
        },
      }
    );

    const updatedBooking = await bookings.findOne({
      _id: new ObjectId(bookingId),
      managerId,
    });

    res.status(200).send({
      success: true,
      message:
        status === "Confirmed"
          ? "Booking accepted successfully"
          : "Booking rejected successfully",
      booking: updatedBooking,
    });
  } catch (error) {
    console.error("Update Booking Status Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to update booking status",
    });
  }
});


// =====================================
// GET ALL CONFIRMED AND MANAGED EVENTS
// =====================================

router.get("/events", verifyManager, async (req, res) => {
  try {
    const db = await connectDB();
    const managerId = req.user.id;

    const events = await db.collection("bookings")
      .find({
        managerId,
        status: {
          $in: [
            "Confirmed",
            "Preparation",
            "In Progress",
            "Completed",
          ],
        },
      })
      .sort({ eventDate: 1 })
      .toArray();

    res.status(200).send({
      success: true,
      events,
    });
  } catch (error) {
    console.error("Get Manager Events Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to load confirmed events",
    });
  }
});


// =====================================
// UPDATE EVENT PROGRESS
// =====================================

router.patch("/events/:id/status", verifyManager, async (req, res) => {
  try {
    const db = await connectDB();

    const managerId = req.user.id;
    const eventId = req.params.id;
    const { status } = req.body;

    // Validate event ID
    if (!ObjectId.isValid(eventId)) {
      return res.status(400).send({
        success: false,
        message: "Invalid event ID",
      });
    }

    // Allowed event status workflow
    const allowedTransitions = {
      Confirmed: "Preparation",
      Preparation: "In Progress",
      "In Progress": "Completed",
    };

    if (!Object.values(allowedTransitions).includes(status)) {
      return res.status(400).send({
        success: false,
        message: "Invalid event status",
      });
    }

    const bookings = db.collection("bookings");

    // Find event belonging to logged-in manager
    const existingEvent = await bookings.findOne({
      _id: new ObjectId(eventId),
      managerId,
    });

    if (!existingEvent) {
      return res.status(404).send({
        success: false,
        message: "Event not found",
      });
    }

    // Check correct status sequence
    const expectedNextStatus = allowedTransitions[existingEvent.status];

    if (expectedNextStatus !== status) {
      return res.status(400).send({
        success: false,
        message: `Event must move from ${existingEvent.status} to ${expectedNextStatus || "no further status"}`,
      });
    }

    // Update only if current status is unchanged
    const updateResult = await bookings.updateOne(
      {
        _id: new ObjectId(eventId),
        managerId,
        status: existingEvent.status,
      },
      {
        $set: {
          status,
          updatedAt: new Date(),
        },
      }
    );

    if (updateResult.modifiedCount === 0) {
      return res.status(409).send({
        success: false,
        message: "Event status was already updated. Please refresh.",
      });
    }

    const updatedEvent = await bookings.findOne({
      _id: new ObjectId(eventId),
      managerId,
    });

    res.status(200).send({
      success: true,
      message: `Event status updated to ${status}`,
      booking: updatedEvent,
    });
  } catch (error) {
    console.error("Update Event Status Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to update event status",
    });
  }
});


// =====================================
// GET MANAGER PAYMENT OVERVIEW
// =====================================

router.get("/payments", verifyManager, async (req, res) => {
  try {
    const db = await connectDB();

    const managerId = req.user.id;

    const bookingsCollection = db.collection("bookings");
    const transactionsCollection = db.collection("transactions");

    // Get completed bookings that are not paid
    const pendingBookings = await bookingsCollection
      .find({
        managerId,
        status: "Completed",
        paymentStatus: { $ne: "Paid" },
      })
      .sort({ eventDate: -1 })
      .toArray();

    // Get all payment transactions of this manager
    const payments = await transactionsCollection
      .find({ managerId })
      .sort({ createdAt: -1 })
      .toArray();

    // Count successful payments
    const successfulPayments = payments.filter(
      (payment) =>
        String(payment.status).toLowerCase() === "success"
    ).length;

    // Calculate total received revenue
    const totalReceived = payments
      .filter(
        (payment) =>
          String(payment.status).toLowerCase() === "success"
      )
      .reduce(
        (total, payment) => total + Number(payment.amount || 0),
        0
      );

    // Calculate pending payment amount
    const pendingAmount = pendingBookings.reduce(
      (total, booking) => total + Number(booking.totalAmount || 0),
      0
    );

    res.status(200).send({
      success: true,

      stats: {
        totalReceived,
        pendingAmount,
        successfulPayments,
        pendingCount: pendingBookings.length,
      },

      payments,
      pendingBookings,
    });
  } catch (error) {
    console.error("Manager Payment Overview Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to load payment information",
    });
  }
});



// Aggregation-based analytics for the signed-in manager.
router.get("/analytics", verifyManager, async (req, res) => {
  try {
    const db = await connectDB();
    const managerId = req.user.id;
    const [statusDistribution, monthlyRevenue, popularPackages] = await Promise.all([
      db.collection("bookings").aggregate([{ $match: { managerId } }, { $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { count: -1 } }]).toArray(),
      db.collection("transactions").aggregate([{ $match: { managerId, status: "Success", createdAt: { $type: "date" } } }, { $group: { _id: { year: { $year: "$createdAt" }, month: { $month: "$createdAt" } }, revenue: { $sum: { $convert: { input: "$amount", to: "double", onError: 0, onNull: 0 } } } } }, { $sort: { "_id.year": 1, "_id.month": 1 } }, { $limit: 12 }]).toArray(),
      db.collection("bookings").aggregate([{ $match: { managerId } }, { $group: { _id: "$packageId", packageName: { $first: "$packageName" }, bookings: { $sum: 1 } } }, { $sort: { bookings: -1 } }, { $limit: 5 }]).toArray(),
    ]);
    res.json({ success: true, analytics: { statusDistribution, monthlyRevenue, popularPackages } });
  } catch (e) { res.status(500).json({ success: false, message: "Could not load manager analytics." }); }
});

export default router;
