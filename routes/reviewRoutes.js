
import express from "express";
import { ObjectId } from "mongodb";

import connectDB from "../config/db.js";
import verifyJWT from "../middleware/verifyJWT.js";

const router = express.Router();

router.get("/package/:packageId", async (req, res) => {
  try {
    if (!ObjectId.isValid(req.params.packageId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid package ID.",
      });
    }

    const db = await connectDB();

    const reviews = await db
      .collection("reviews")
      .find({
        packageId: req.params.packageId,
        isVisible: { $ne: false },
      })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray();

    res.json({
      success: true,
      reviews,
    });
  } catch {
    res.status(500).json({
      success: false,
      message: "Could not load reviews.",
    });
  }
});

router.post("/", verifyJWT(["customer"]), async (req, res) => {
  try {
    const {
      bookingId,
      rating,
      comment = "",
    } = req.body;

    if (
      !ObjectId.isValid(bookingId) ||
      !Number.isInteger(Number(rating)) ||
      Number(rating) < 1 ||
      Number(rating) > 5
    ) {
      return res.status(400).json({
        success: false,
        message: "Select a booking and rating from 1 to 5.",
      });
    }

    const db = await connectDB();

    const booking = await db
      .collection("bookings")
      .findOne({
        _id: new ObjectId(bookingId),
        customerId: req.user.id,
        status: "Completed",
        paymentStatus: "Paid",
      });

    if (!booking) {
      return res.status(403).json({
        success: false,
        message:
          "Only customers with a completed and paid booking can review.",
      });
    }

    const existing = await db
      .collection("reviews")
      .findOne({ bookingId });

    if (existing) {
      return res.status(409).json({
        success: false,
        message:
          "You have already reviewed this booking.",
      });
    }

    const review = {
      bookingId,
      packageId: booking.packageId,
      customerId: req.user.id,
      customerName: req.user.name,
      rating: Number(rating),
      comment: String(comment).trim().slice(0, 1000),
      isVisible: true,
      createdAt: new Date(),
    };

    const result = await db
      .collection("reviews")
      .insertOne(review);

    res.status(201).json({
      success: true,
      review: {
        ...review,
        _id: result.insertedId,
      },
    });
  } catch (e) {
    res.status(500).json({
      success: false,
      message: "Could not submit review.",
    });
  }
});

export default router;
