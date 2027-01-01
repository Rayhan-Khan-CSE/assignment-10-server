
import express from "express";
import { ObjectId } from "mongodb";

import connectDB from "../config/db.js";

const router = express.Router();

router.get("/", async (req, res) => {
  try {
    const db = await connectDB();

    const page = Math.max(
      1,
      Number.parseInt(req.query.page || "1", 10)
    );

    const limit = Math.min(
      24,
      Math.max(
        1,
        Number.parseInt(req.query.limit || "9", 10)
      )
    );

    const filter = {
      isAvailable: { $ne: false },
      status: { $nin: ["Inactive", "Hidden"] },
    };

    if (req.query.search?.trim()) {
      filter.packageName = {
        $regex: req.query.search
          .trim()
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        $options: "i",
      };
    }

    if (req.query.category) {
      filter.category = req.query.category;
    }

    const min =
      req.query.minPrice === undefined
        ? null
        : Number(req.query.minPrice);

    const max =
      req.query.maxPrice === undefined
        ? null
        : Number(req.query.maxPrice);

    if (
      (min !== null && Number.isFinite(min)) ||
      (max !== null && Number.isFinite(max))
    ) {
      filter.pricePerPerson = {};

      if (min !== null && Number.isFinite(min)) {
        filter.pricePerPerson.$gte = min;
      }

      if (max !== null && Number.isFinite(max)) {
        filter.pricePerPerson.$lte = max;
      }
    }

    const sort =
      req.query.sort === "high-low"
        ? { pricePerPerson: -1 }
        : req.query.sort === "low-high"
          ? { pricePerPerson: 1 }
          : { createdAt: -1 };

    const collection = db.collection("cateringPackages");

    const [packages, total] = await Promise.all([
      collection
        .find(filter)
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),

      collection.countDocuments(filter),
    ]);

    res.json({
      success: true,
      packages,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (e) {
    console.error(e);

    res.status(500).json({
      success: false,
      message: "Could not load packages.",
    });
  }
});

router.get("/:id", async (req, res) => {
  try {
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid package ID.",
      });
    }

    const db = await connectDB();

    const item = await db
      .collection("cateringPackages")
      .findOne({
        _id: new ObjectId(req.params.id),
        isAvailable: { $ne: false },
        status: { $nin: ["Inactive", "Hidden"] },
      });

    if (!item) {
      return res.status(404).json({
        success: false,
        message: "Package not found.",
      });
    }

    const manager = await db
      .collection("user")
      .findOne(
        {
          $or: [
            { id: item.managerId },
            ...(
              ObjectId.isValid(item.managerId || "")
                ? [{ _id: new ObjectId(item.managerId) }]
                : []
            ),
          ],
        },
        {
          projection: {
            name: 1,
            email: 1,
            image: 1,
          },
        }
      );

    res.json({
      success: true,
      package: item,
      manager: manager
        ? {
            name: manager.name,
            email: manager.email,
            image: manager.image,
          }
        : null,
    });
  } catch (e) {
    res.status(500).json({
      success: false,
      message: "Could not load package details.",
    });
  }
});

export default router;
