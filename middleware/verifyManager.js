import connectDB from "../config/db.js";
import { ObjectId } from "mongodb";

const verifyManager = async (req, res, next) => {
  try {
    // Get login cookie
    const cookie = req.headers.cookie;

    if (!cookie) {
      return res.status(401).send({
        success: false,
        message: "Please login first",
      });
    }

    // Verify Better Auth session
    const response = await fetch(
      `${process.env.FRONTEND_URL}/api/auth/get-session`,
      {
        method: "GET",
        headers: {
          cookie,
        },
      }
    );

    const session = await response.json();

    if (!response.ok || !session?.user) {
      return res.status(401).send({
        success: false,
        message: "Please login first",
      });
    }

    // Check manager role
    if (session.user.role !== "manager") {
      return res.status(403).send({
        success: false,
        message: "Access denied. Manager only.",
      });
    }

    // Get latest manager information from MongoDB
    const db = await connectDB();

    const userId = session.user.id;

    const managerQuery = {
      role: "manager",
      $or: [{ id: userId }, { _id: userId }],
    };

    // Also check ObjectId if MongoDB stores _id as ObjectId
    if (ObjectId.isValid(userId)) {
      managerQuery.$or.push({
        _id: new ObjectId(userId),
      });
    }

    const manager = await db.collection("user").findOne(managerQuery);

    // Check whether manager exists and is active
    if (!manager || manager.isActive === false) {
      return res.status(403).send({
        success: false,
        message: "Your manager account is inactive.",
      });
    }

    // Save logged-in manager
    req.user = {
      ...session.user,
      isActive: manager.isActive,
    };

    next();
  } catch (error) {
    console.error("Manager Authentication Error:", error);

    return res.status(500).send({
      success: false,
      message: "Authentication failed",
    });
  }
};

export default verifyManager;