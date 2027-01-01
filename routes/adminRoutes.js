import express from "express";
import { ObjectId } from "mongodb";
import connectDB from "../config/db.js";
import verifyAdmin from "../middleware/verifyAdmin.js";
import verifyJWT from "../middleware/verifyJWT.js";
const router = express.Router();
router.get("/dashboard", verifyAdmin, async (req, res) => {
  try {
    const db = await connectDB();
    const totalCustomers = await db
      .collection("user")
      .countDocuments({
        role: "customer",
      });
    const totalManagers = await db
      .collection("user")
      .countDocuments({
        role: "manager",
      });
    const totalPackages = await db
      .collection("cateringPackages")
      .countDocuments();
    const totalBookings = await db
      .collection("bookings")
      .countDocuments();
    const totalCompletedEvents = await db
      .collection("bookings")
      .countDocuments({
        status: "Completed",
      });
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
        const managerId =
          manager.id || manager._id.toString();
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
    const managerId =
      manager.id || manager._id.toString();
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
router.patch(
  "/managers/:id/status",
  verifyAdmin,
  async (req, res) => {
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
  }
);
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
    const totalBookings = await db
      .collection("bookings")
      .countDocuments({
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
router.patch(
  "/customers/:id/role",
  verifyAdmin,
  async (req, res) => {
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
  }
);
router.get(
  "/all-bookings",
  verifyJWT(["admin"]),
  async (req, res) => {
    try {
      const db = await connectDB();
      const {
        search = "",
        status = "",
        paymentStatus = "",
      } = req.query;
      const filter = {};
      if (status) filter.status = status;
      if (paymentStatus) filter.paymentStatus = paymentStatus;
      if (search.trim()) {
        filter.$or = [
          {
            customerName: {
              $regex: search.trim(),
              $options: "i",
            },
          },
          {
            packageName: {
              $regex: search.trim(),
              $options: "i",
            },
          },
          {
            eventLocation: {
              $regex: search.trim(),
              $options: "i",
            },
          },
        ];
      }
      const bookings = await db
        .collection("bookings")
        .find(filter)
        .sort({ createdAt: -1 })
        .limit(300)
        .toArray();
      res.json({
        success: true,
        bookings,
      });
    } catch (e) {
      res.status(500).json({
        success: false,
        message: "Could not load bookings.",
      });
    }
  }
);
router.get(
  "/all-packages",
  verifyJWT(["admin"]),
  async (req, res) => {
    try {
      const db = await connectDB();
      const { search = "", category = "" } = req.query;
      const filter = {};
      if (category) filter.category = category;
      if (search.trim()) {
        filter.packageName = {
          $regex: search.trim(),
          $options: "i",
        };
      }
      const packages = await db
        .collection("cateringPackages")
        .find(filter)
        .sort({ createdAt: -1 })
        .limit(300)
        .toArray();
      res.json({
        success: true,
        packages,
      });
    } catch {
      res.status(500).json({
        success: false,
        message: "Could not load packages.",
      });
    }
  }
);
router.patch(
  "/all-packages/:id",
  verifyJWT(["admin"]),
  async (req, res) => {
    try {
      if (!ObjectId.isValid(req.params.id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid package ID.",
        });
      }
      const allowed = [
        "packageName",
        "description",
        "category",
        "image",
        "pricePerPerson",
        "minGuestCount",
        "additionalInfo",
        "isAvailable",
      ];
      const update = {
        updatedAt: new Date(),
      };
      for (const key of allowed) {
        if (req.body[key] !== undefined) {
          update[key] = req.body[key];
        }
      }
      if (
        update.packageName !== undefined &&
        !String(update.packageName).trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Package name is required.",
        });
      }
      if (
        update.pricePerPerson !== undefined &&
        (
          !Number.isFinite(Number(update.pricePerPerson)) ||
          Number(update.pricePerPerson) <= 0
        )
      ) {
        return res.status(400).json({
          success: false,
          message: "Price must be greater than zero.",
        });
      }
      if (
        update.minGuestCount !== undefined &&
        (
          !Number.isInteger(Number(update.minGuestCount)) ||
          Number(update.minGuestCount) <= 0
        )
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Minimum guest count must be a positive integer.",
        });
      }
      if (update.pricePerPerson !== undefined) {
        update.pricePerPerson = Number(update.pricePerPerson);
      }
      if (update.minGuestCount !== undefined) {
        update.minGuestCount = Number(update.minGuestCount);
      }
      const db = await connectDB();
      const result = await db
        .collection("cateringPackages")
        .updateOne(
          {
            _id: new ObjectId(req.params.id),
          },
          {
            $set: update,
          }
        );
      if (!result.matchedCount) {
        return res.status(404).json({
          success: false,
          message: "Package not found.",
        });
      }
      res.json({
        success: true,
        message: "Package updated.",
      });
    } catch {
      res.status(500).json({
        success: false,
        message: "Could not update package.",
      });
    }
  }
);
router.patch(
  "/all-packages/:id/visibility",
  verifyJWT(["admin"]),
  async (req, res) => {
    try {
      if (
        !ObjectId.isValid(req.params.id) ||
        typeof req.body.isAvailable !== "boolean"
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid request.",
        });
      }
      const db = await connectDB();
      const result = await db
        .collection("cateringPackages")
        .updateOne(
          {
            _id: new ObjectId(req.params.id),
          },
          {
            $set: {
              isAvailable: req.body.isAvailable,
              updatedAt: new Date(),
            },
          }
        );
      if (!result.matchedCount) {
        return res.status(404).json({
          success: false,
          message: "Package not found.",
        });
      }
      res.json({
        success: true,
        message: "Package visibility updated.",
      });
    } catch {
      res.status(500).json({
        success: false,
        message: "Could not update package.",
      });
    }
  }
);
router.delete(
  "/all-packages/:id",
  verifyJWT(["admin"]),
  async (req, res) => {
    try {
      if (!ObjectId.isValid(req.params.id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid package ID.",
        });
      }
      const db = await connectDB();
      const id = req.params.id;
      const used = await db
        .collection("bookings")
        .countDocuments({
          packageId: id,
        });
      if (used) {
        await db.collection("cateringPackages").updateOne(
          {
            _id: new ObjectId(id),
          },
          {
            $set: {
              isAvailable: false,
              status: "Archived",
              updatedAt: new Date(),
            },
          }
        );
        return res.json({
          success: true,
          message:
            "Package archived to preserve booking history.",
        });
      }
      await db.collection("cateringPackages").deleteOne({
        _id: new ObjectId(id),
      });
      res.json({
        success: true,
        message: "Package deleted.",
      });
    } catch {
      res.status(500).json({
        success: false,
        message: "Could not delete package.",
      });
    }
  }
);
router.get(
  "/all-transactions",
  verifyJWT(["admin"]),
  async (_req, res) => {
    try {
      const db = await connectDB();
      const transactions = await db
        .collection("transactions")
        .find({})
        .sort({ createdAt: -1 })
        .limit(500)
        .toArray();
      const summary = await db
        .collection("transactions")
        .aggregate([
          {
            $group: {
              _id: "$status",
              count: {
                $sum: 1,
              },
              amount: {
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
      res.json({
        success: true,
        transactions,
        summary,
      });
    } catch {
      res.status(500).json({
        success: false,
        message: "Could not load transactions.",
      });
    }
  }
);
router.get(
  "/analytics",
  verifyJWT(["admin"]),
  async (_req, res) => {
    try {
      const db = await connectDB();
      const bookings = db.collection("bookings");
      const transactions = db.collection("transactions");
      const [
        statusDistribution,
        popularPackages,
        monthlyRevenue,
        managerBookings,
        awaitingPayment,
      ] = await Promise.all([
        bookings
          .aggregate([
            {
              $group: {
                _id: "$status",
                count: {
                  $sum: 1,
                },
              },
            },
            {
              $sort: {
                count: -1,
              },
            },
          ])
          .toArray(),
        bookings
          .aggregate([
            {
              $group: {
                _id: "$packageId",
                packageName: {
                  $first: "$packageName",
                },
                bookings: {
                  $sum: 1,
                },
              },
            },
            {
              $sort: {
                bookings: -1,
              },
            },
            {
              $limit: 5,
            },
          ])
          .toArray(),
        transactions
          .aggregate([
            {
              $match: {
                status: "Success",
                createdAt: {
                  $type: "date",
                },
              },
            },
            {
              $group: {
                _id: {
                  year: {
                    $year: "$createdAt",
                  },
                  month: {
                    $month: "$createdAt",
                  },
                },
                revenue: {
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
            {
              $sort: {
                "_id.year": 1,
                "_id.month": 1,
              },
            },
            {
              $limit: 12,
            },
          ])
          .toArray(),
        bookings
          .aggregate([
            {
              $group: {
                _id: "$managerId",
                bookings: {
                  $sum: 1,
                },
              },
            },
            {
              $sort: {
                bookings: -1,
              },
            },
            {
              $limit: 10,
            },
          ])
          .toArray(),
        bookings.countDocuments({
          status: "Completed",
          paymentStatus: {
            $ne: "Paid",
          },
        }),
      ]);
      res.json({
        success: true,
        analytics: {
          statusDistribution,
          popularPackages,
          monthlyRevenue,
          managerBookings,
          awaitingPayment,
        },
      });
    } catch (e) {
      res.status(500).json({
        success: false,
        message: "Could not generate analytics.",
      });
    }
  }
);
export default router;