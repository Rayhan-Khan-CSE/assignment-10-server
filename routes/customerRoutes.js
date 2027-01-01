
import express from "express";
import { ObjectId } from "mongodb";

import connectDB from "../config/db.js";
import verifyCustomer from "../middleware/verifyCustomer.js";

const router = express.Router();

// =====================================
// CUSTOMER DASHBOARD OVERVIEW
// =====================================

router.get("/dashboard", verifyCustomer, async (req, res) => {
    try {
        const db = await connectDB();
        const customerId = req.user.id;

        const bookingsCollection = db.collection("bookings");
        const transactionsCollection = db.collection("transactions");

        const totalBookings = await bookingsCollection.countDocuments({
            customerId,
        });

        const pendingRequests = await bookingsCollection.countDocuments({
            customerId,
            status: "Pending",
        });

        const confirmedBookings = await bookingsCollection.countDocuments({
            customerId,
            status: {
                $in: ["Confirmed", "Preparation", "In Progress"],
            },
        });

        const completedEvents = await bookingsCollection.countDocuments({
            customerId,
            status: "Completed",
        });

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
                    totalPaid: { $sum: "$amount" },
                },
            },
        ]).toArray();

        const totalAmountPaid = paymentResult[0]?.totalPaid || 0;

        const recentBookings = await bookingsCollection
            .find({ customerId })
            .sort({ createdAt: -1 })
            .limit(5)
            .toArray();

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

// =====================================
// CREATE CUSTOMER BOOKING
// =====================================

router.post("/bookings", verifyCustomer, async (req, res) => {
    try {
        const db = await connectDB();

        const {
            packageId,
            eventDate,
            eventLocation,
            guestCount,
            customerPhone,
            specialRequirements,
        } = req.body;

        // Validate required fields
        if (
            !packageId ||
            !eventDate ||
            !eventLocation ||
            !guestCount ||
            !customerPhone
        ) {
            return res.status(400).send({
                success: false,
                message: "Please provide all required booking information, including phone number.",
            });
        }

        // Validate Bangladesh mobile number
        const cleanPhone = String(customerPhone).trim();

        if (!/^01[3-9]\d{8}$/.test(cleanPhone)) {
            return res.status(400).send({
                success: false,
                message: "Please enter a valid 11-digit Bangladesh mobile number.",
            });
        }

        // Validate event date
        const parsedEventDate = new Date(eventDate);

        if (
            Number.isNaN(parsedEventDate.getTime()) ||
            parsedEventDate <= new Date()
        ) {
            return res.status(400).send({
                success: false,
                message: "Event date must be a valid future date",
            });
        }

        // Validate package ID
        if (!ObjectId.isValid(packageId)) {
            return res.status(400).send({
                success: false,
                message: "Invalid package ID",
            });
        }

        // Validate guest count
        const numberOfGuests = Number(guestCount);

        if (
            !Number.isInteger(numberOfGuests) ||
            numberOfGuests <= 0
        ) {
            return res.status(400).send({
                success: false,
                message: "Guest count must be a positive whole number",
            });
        }

        // Get actual package information from MongoDB
        const packageInfo = await db
            .collection("cateringPackages")
            .findOne({
                _id: new ObjectId(packageId),
                isAvailable: { $ne: false },
                status: { $ne: "Inactive" },
            });

        if (!packageInfo) {
            return res.status(404).send({
                success: false,
                message: "Catering package not found or unavailable",
            });
        }

        if (numberOfGuests < Number(packageInfo.minGuestCount || 1)) {
            return res.status(400).send({
                success: false,
                message: `Minimum guest count is ${packageInfo.minGuestCount}`,
            });
        }

        // Get actual package price from database
        const pricePerPerson = Number(packageInfo.pricePerPerson);

        if (
            !Number.isFinite(pricePerPerson) ||
            pricePerPerson < 0
        ) {
            return res.status(400).send({
                success: false,
                message: "Invalid package price",
            });
        }

        // Calculate total amount on backend
        const totalAmount = pricePerPerson * numberOfGuests;

        // Create booking document
        const newBooking = {
            customerId: req.user.id,
            customerName: req.user.name || "",
            customerEmail: req.user.email || "",

            // Save customer phone for SSLCommerz payment
            customerPhone: cleanPhone,

            managerId: packageInfo.managerId,

            packageId,
            packageName: packageInfo.packageName,

            // Save package information as a snapshot
            packageDescription: packageInfo.description || "",
            menuItems: packageInfo.menuItems || [],

            pricePerPerson,
            guestCount: numberOfGuests,
            totalAmount,

            eventDate: parsedEventDate,
            eventLocation,

            specialRequirements: specialRequirements || "",

            status: "Pending",
            paymentStatus: "Unpaid",

            createdAt: new Date(),
            updatedAt: new Date(),
        };

        // Save booking in MongoDB
        const result = await db
            .collection("bookings")
            .insertOne(newBooking);

        res.status(201).send({
            success: true,
            message: "Booking request submitted successfully",
            bookingId: result.insertedId,
            booking: {
                ...newBooking,
                _id: result.insertedId,
            },
        });

    } catch (error) {
        console.error("Create Booking Error:", error);

        res.status(500).send({
            success: false,
            message: "Failed to create booking",
        });
    }
});

// =====================================
// GET ALL CUSTOMER BOOKINGS
// =====================================

router.get("/bookings", verifyCustomer, async (req, res) => {
    try {
        const db = await connectDB();
        const customerId = req.user.id;

        const bookings = await db
            .collection("bookings")
            .find({ customerId })
            .sort({ createdAt: -1 })
            .toArray();

        res.status(200).send({
            success: true,
            bookings,
        });

    } catch (error) {
        console.error("Get Customer Bookings Error:", error);

        res.status(500).send({
            success: false,
            message: "Failed to load bookings",
        });
    }
});

// =====================================
// GET INDIVIDUAL BOOKING DETAILS
// =====================================

router.get("/bookings/:id", verifyCustomer, async (req, res) => {
    try {
        const db = await connectDB();
        const customerId = req.user.id;
        const bookingId = req.params.id;

        if (!ObjectId.isValid(bookingId)) {
            return res.status(400).send({
                success: false,
                message: "Invalid booking ID",
            });
        }

        const booking = await db.collection("bookings").findOne({
            _id: new ObjectId(bookingId),
            customerId,
        });

        if (!booking) {
            return res.status(404).send({
                success: false,
                message: "Booking not found",
            });
        }

        res.status(200).send({
            success: true,
            booking,
        });

    } catch (error) {
        console.error("Booking Details Error:", error);

        res.status(500).send({
            success: false,
            message: "Failed to load booking details",
        });
    }
});

// =====================================
// CANCEL PENDING BOOKING
// =====================================

router.patch("/bookings/:id/cancel", verifyCustomer, async (req, res) => {
    try {
        const db = await connectDB();
        const customerId = req.user.id;
        const bookingId = req.params.id;

        if (!ObjectId.isValid(bookingId)) {
            return res.status(400).send({
                success: false,
                message: "Invalid booking ID",
            });
        }

        const bookingsCollection = db.collection("bookings");

        const booking = await bookingsCollection.findOne({
            _id: new ObjectId(bookingId),
            customerId,
        });

        if (!booking) {
            return res.status(404).send({
                success: false,
                message: "Booking not found",
            });
        }

        if (booking.status !== "Pending") {
            return res.status(400).send({
                success: false,
                message: "Only pending bookings can be cancelled",
            });
        }

        await bookingsCollection.updateOne(
            {
                _id: new ObjectId(bookingId),
                customerId,
                status: "Pending",
            },
            {
                $set: {
                    status: "Cancelled",
                    cancelledAt: new Date(),
                    updatedAt: new Date(),
                },
            }
        );

        res.status(200).send({
            success: true,
            message: "Booking cancelled successfully",
        });

    } catch (error) {
        console.error("Cancel Booking Error:", error);

        res.status(500).send({
            success: false,
            message: "Failed to cancel booking",
        });
    }
});

// =====================================
// GET CUSTOMER PAYMENT HISTORY
// =====================================

router.get("/payments", verifyCustomer, async (req, res) => {
    try {
        const db = await connectDB();
        const customerId = req.user.id;

        const payments = await db
            .collection("transactions")
            .find({ customerId })
            .sort({ createdAt: -1 })
            .toArray();

        res.status(200).send({
            success: true,
            payments,
        });

    } catch (error) {
        console.error("Customer Payment History Error:", error);

        res.status(500).send({
            success: false,
            message: "Failed to load payment history",
        });
    }
});

export default router;
