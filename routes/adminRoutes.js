
import express from "express";
import { ObjectId } from "mongodb";
import connectDB from "../config/db.js";
import verifyAdmin from "../middleware/verifyAdmin.js";

const router = express.Router();

// GET ALL CATERING MANAGERS
router.get("/managers", verifyAdmin, async (req, res) => {
  try {
    const db = await connectDB();

    const managers = await db
      .collection("user")
      .find({ role: "manager" })
      .sort({ createdAt: -1 })
      .toArray();

    // Get package and booking counts for every manager
    const managerList = await Promise.all(
      managers.map(async (manager) => {
        const managerId = manager.id || manager._id.toString();

        const totalPackages = await db
          .collection("cateringPackages")
          .countDocuments({ managerId });

        const totalBookings = await db
          .collection("bookings")
          .countDocuments({ managerId });

        return {
          _id: manager._id.toString(),
          id: managerId,
          name: manager.name || "Unnamed Manager",
          email: manager.email || "",
          image: manager.image || "",
          isActive: manager.isActive !== false,
          createdAt: manager.createdAt || null,
          totalPackages,
          totalBookings,
        };
      })
    );

    res.status(200).send({
      success: true,
      managers: managerList,
    });
  } catch (error) {
    console.error("Get Managers Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to load managers",
    });
  }
});

// GET SINGLE MANAGER DETAILS
router.get("/managers/:id", verifyAdmin, async (req, res) => {
  try {
    const db = await connectDB();
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        success: false,
        message: "Invalid manager ID",
      });
    }

    const manager = await db.collection("user").findOne({
      _id: new ObjectId(id),
      role: "manager",
    });

    if (!manager) {
      return res.status(404).send({
        success: false,
        message: "Manager not found",
      });
    }

    const managerId = manager.id || manager._id.toString();

    const packages = await db
      .collection("cateringPackages")
      .find({ managerId })
      .sort({ createdAt: -1 })
      .toArray();

    const bookings = await db
      .collection("bookings")
      .find({ managerId })
      .sort({ createdAt: -1 })
      .toArray();

    res.status(200).send({
      success: true,
      manager: {
        _id: manager._id.toString(),
        id: managerId,
        name: manager.name || "Unnamed Manager",
        email: manager.email || "",
        image: manager.image || "",
        isActive: manager.isActive !== false,
        createdAt: manager.createdAt || null,
      },
      packages,
      bookings,
    });
  } catch (error) {
    console.error("Manager Details Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to load manager details",
    });
  }
});

// ACTIVATE OR DEACTIVATE MANAGER
router.patch("/managers/:id/status", verifyAdmin, async (req, res) => {
  try {
    const db = await connectDB();
    const { id } = req.params;
    const { isActive } = req.body;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        success: false,
        message: "Invalid manager ID",
      });
    }

    if (typeof isActive !== "boolean") {
      return res.status(400).send({
        success: false,
        message: "A valid account status is required",
      });
    }

    const result = await db.collection("user").updateOne(
      {
        _id: new ObjectId(id),
        role: "manager",
      },
      {
        $set: {
          isActive,
          updatedAt: new Date(),
        },
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).send({
        success: false,
        message: "Manager not found",
      });
    }

    res.status(200).send({
      success: true,
      message: isActive
        ? "Manager account activated successfully"
        : "Manager account deactivated successfully",
    });
  } catch (error) {
    console.error("Update Manager Status Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to update manager status",
    });
  }
});

export default router;
