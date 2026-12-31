import express from "express";
import { ObjectId } from "mongodb";
import connectDB from "../config/db.js";
import verifyAdmin from "../middleware/verifyAdmin.js";

const router = express.Router();

// ==========================================
// ADMIN DASHBOARD STATISTICS
// ==========================================

router.get("/dashboard", verifyAdmin, async (req, res) => {
  try {
    const db = await connectDB();

    const totalCustomers = await db.collection("user").countDocuments({
      role: "customer",
    });

    const totalManagers = await db.collection("user").countDocuments({
      role: "manager",
    });

    const totalPackages = await db
      .collection("cateringPackages")
      .countDocuments();

    const totalBookings = await db.collection("bookings").countDocuments();

    const totalCompletedEvents = await db.collection("bookings").countDocuments({
      status: "Completed",
    });

    const revenueResult = await db
      .collection("transactions")
      .aggregate([
        { $match: { status: "Success" } },
        {
          $group: {
            _id: null,
            totalRevenue: {
              $sum: {
                $convert: {
                  input: "$amount",
                  to: "double",
                  onError: 0,
                  onNull: 0,
                },
              },
            },
          },
        },
      ])
      .toArray();

    res.status(200).send({
      success: true,
      statistics: {
        totalCustomers,
        totalManagers,
        totalPackages,
        totalBookings,
        totalCompletedEvents,
        totalRevenue: revenueResult[0]?.totalRevenue || 0,
      },
    });
  } catch (error) {
    console.error("Admin Dashboard Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to load dashboard statistics",
    });
  }
});

// ==========================================
// GET ALL CATERING MANAGERS
// ==========================================

router.get("/managers", verifyAdmin, async (req, res) => {
  try {
    const db = await connectDB();

    const managers = await db
      .collection("user")
      .find({ role: "manager" })
      .sort({ createdAt: -1 })
      .toArray();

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

// ==========================================
// GET SINGLE MANAGER DETAILS
// ==========================================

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

// ==========================================
// ACTIVATE OR DEACTIVATE MANAGER
// ==========================================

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

// ==========================================
// GET ALL CUSTOMERS
// ==========================================

router.get("/customers", verifyAdmin, async (req, res) => {
  try {
    const db = await connectDB();

    const customers = await db
      .collection("user")
      .find({ role: "customer" })
      .sort({ createdAt: -1 })
      .project({
        name: 1,
        email: 1,
        image: 1,
        role: 1,
        createdAt: 1,
        emailVerified: 1,
      })
      .toArray();

    const customerList = customers.map((customer) => ({
      _id: customer._id.toString(),
      name: customer.name || "Unnamed Customer",
      email: customer.email || "",
      image: customer.image || "",
      role: customer.role,
      createdAt: customer.createdAt || null,
      emailVerified: customer.emailVerified || false,
    }));

    res.status(200).send({
      success: true,
      customers: customerList,
    });
  } catch (error) {
    console.error("Get Customers Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to load customers",
    });
  }
});

// ==========================================
// GET SINGLE CUSTOMER DETAILS
// ==========================================

router.get("/customers/:id", verifyAdmin, async (req, res) => {
  try {
    const db = await connectDB();
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        success: false,
        message: "Invalid customer ID",
      });
    }

    const customer = await db.collection("user").findOne(
      {
        _id: new ObjectId(id),
        role: "customer",
      },
      {
        projection: {
          name: 1,
          email: 1,
          image: 1,
          role: 1,
          createdAt: 1,
          emailVerified: 1,
        },
      }
    );

    if (!customer) {
      return res.status(404).send({
        success: false,
        message: "Customer not found",
      });
    }

    const totalBookings = await db.collection("bookings").countDocuments({
      customerId: customer.id || customer._id.toString(),
    });

    res.status(200).send({
      success: true,
      customer: {
        _id: customer._id.toString(),
        name: customer.name || "Unnamed Customer",
        email: customer.email || "",
        image: customer.image || "",
        role: customer.role,
        createdAt: customer.createdAt || null,
        emailVerified: customer.emailVerified || false,
        totalBookings,
      },
    });
  } catch (error) {
    console.error("Customer Details Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to load customer details",
    });
  }
});

// ==========================================
// CHANGE CUSTOMER ROLE
// ==========================================

router.patch("/customers/:id/role", verifyAdmin, async (req, res) => {
  try {
    const db = await connectDB();
    const { id } = req.params;
    const { role } = req.body;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        success: false,
        message: "Invalid customer ID",
      });
    }

    if (!["admin", "manager"].includes(role)) {
      return res.status(400).send({
        success: false,
        message: "Role must be admin or manager",
      });
    }

    // Only existing customers can be promoted through this route
    const result = await db.collection("user").updateOne(
      {
        _id: new ObjectId(id),
        role: "customer",
      },
      {
        $set: {
          role,
          ...(role === "manager" ? { isActive: true } : {}),
          updatedAt: new Date(),
      },
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).send({
        success: false,
        message: "Customer not found or role already changed",
      });
    }

    res.status(200).send({
      success: true,
      message: `Customer role changed to ${role} successfully`,
    });
  } catch (error) {
    console.error("Change Customer Role Error:", error);

    res.status(500).send({
      success: false,
      message: "Failed to change customer role",
    });
  }
});

export default router;