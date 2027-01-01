
import express from 'express';
import { ObjectId } from 'mongodb';
import crypto from 'node:crypto';

import connectDB from '../config/db.js';
import verifyJWT from '../middleware/verifyJWT.js';

const router = express.Router();

const apiBase = () =>
    process.env.SSLCOMMERZ_IS_LIVE === 'true'
        ? 'https://securepay.sslcommerz.com'
        : 'https://sandbox.sslcommerz.com';

// =====================================
// INITIATE PAYMENT
// =====================================

router.post('/initiate/:bookingId', verifyJWT(['customer']), async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.bookingId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid booking ID.',
            });
        }

        const db = await connectDB();

        const booking = await db.collection('bookings').findOne({
            _id: new ObjectId(req.params.bookingId),
            customerId: req.user.id,
        });

        if (!booking) {
            return res.status(404).json({
                success: false,
                message: 'Booking not found.',
            });
        }

        if (booking.status !== 'Completed') {
            return res.status(400).json({
                success: false,
                message: 'Payment is available only after the event is completed.',
            });
        }

        if (booking.paymentStatus === 'Paid') {
            return res.status(409).json({
                success: false,
                message: 'This booking is already paid.',
            });
        }

        if (
            !process.env.SSLCOMMERZ_STORE_ID ||
            !process.env.SSLCOMMERZ_STORE_PASSWORD
        ) {
            return res.status(503).json({
                success: false,
                message: 'Payment gateway is not configured.',
            });
        }

        // Get customer phone
        const customerPhone = String(
            booking.customerPhone ||
            req.user.phone ||
            booking.phone ||
            ''
        ).trim();

        if (!customerPhone) {
            return res.status(400).json({
                success: false,
                message: 'Customer phone number is missing. Please update your booking information.',
            });
        }

        const amount = Number(booking.totalAmount);

        if (!Number.isFinite(amount) || amount <= 0) {
            return res.status(400).json({
                success: false,
                message: 'Invalid booking amount.',
            });
        }

        const tranId = `CP-${booking._id}-${crypto.randomUUID()}`;

        const tx = {
            tranId,
            bookingId: booking._id.toString(),
            customerId: req.user.id,
            managerId: booking.managerId,
            amount,
            currency: 'BDT',
            status: 'Pending',
            createdAt: new Date(),
        };

        await db.collection('transactions').insertOne(tx);

        const serverUrl = process.env.SERVER_URL;
        const frontendUrl =
            process.env.FRONTEND_URL || 'http://localhost:3000';

        if (!serverUrl) {
            return res.status(503).json({
                success: false,
                message: 'SERVER_URL is not configured.',
            });
        }

        const body = new URLSearchParams({
            store_id: process.env.SSLCOMMERZ_STORE_ID,
            store_passwd: process.env.SSLCOMMERZ_STORE_PASSWORD,

            total_amount: amount.toFixed(2),
            currency: 'BDT',
            tran_id: tranId,

            success_url: `${serverUrl}/api/payment/success`,
            fail_url: `${serverUrl}/api/payment/fail`,
            cancel_url: `${serverUrl}/api/payment/cancel`,
            ipn_url: `${serverUrl}/api/payment/ipn`,

            product_name: booking.packageName || 'CaterPro catering service',
            product_category: 'Catering',
            product_profile: 'service',

            cus_name: booking.customerName || req.user.name || 'CaterPro Customer',
            cus_email: booking.customerEmail || req.user.email || 'customer@example.com',
            cus_phone: customerPhone,

            cus_add1: booking.eventLocation || 'Bangladesh',
            cus_city: 'Dhaka',
            cus_country: 'Bangladesh',

            shipping_method: 'NO',
            num_of_item: '1',

            value_a: booking._id.toString(),
            value_b: req.user.id,
        });

        const gatewayResponse = await fetch(
            `${apiBase()}/gwprocess/v4/api.php`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
                body,
            }
        );

        const data = await gatewayResponse.json();

        if (
            !gatewayResponse.ok ||
            data.status !== 'SUCCESS' ||
            !data.GatewayPageURL
        ) {
            await db.collection('transactions').updateOne(
                { tranId },
                {
                    $set: {
                        status: 'Failed',
                        gatewayResponse: data,
                        updatedAt: new Date(),
                    },
                }
            );

            return res.status(502).json({
                success: false,
                message: data.failedreason || 'Could not start payment.',
            });
        }

        await db.collection('transactions').updateOne(
            { tranId },
            {
                $set: {
                    sessionKey: data.sessionkey,
                    updatedAt: new Date(),
                },
            }
        );

        return res.json({
            success: true,
            paymentUrl: data.GatewayPageURL,
            tranId,
        });

    } catch (error) {
        console.error('Payment initiation:', error);

        return res.status(500).json({
            success: false,
            message: 'Payment initiation failed.',
        });
    }
});

// =====================================
// VERIFY PAYMENT
// =====================================

async function verifyAndUpdate(req, res) {
    try {
        const tranId = req.body.tran_id || req.query.tran_id;
        const valId = req.body.val_id || req.query.val_id;

        if (!tranId || !valId) {
            return res.status(400).send('Invalid payment callback');
        }

        const db = await connectDB();

        const tx = await db.collection('transactions').findOne({ tranId });

        if (!tx) {
            return res.status(404).send('Transaction not found');
        }

        let verifiedSuccess = tx.status === 'Success';

        if (!verifiedSuccess) {
            const validationUrl =
                `${apiBase()}/validator/api/validationserverAPI.php` +
                `?val_id=${encodeURIComponent(valId)}` +
                `&store_id=${encodeURIComponent(process.env.SSLCOMMERZ_STORE_ID)}` +
                `&store_passwd=${encodeURIComponent(process.env.SSLCOMMERZ_STORE_PASSWORD)}` +
                `&format=json`;

            const validationResponse = await fetch(validationUrl);
            const validation = await validationResponse.json();

            const valid =
                validation.status === 'VALID' ||
                validation.status === 'VALIDATED';

            const sameAmount =
                Math.abs(Number(validation.amount) - Number(tx.amount)) < 0.01;

            const sameCurrency = validation.currency === 'BDT';
            const sameTransaction = validation.tran_id === tranId;

            if (valid && sameAmount && sameCurrency && sameTransaction) {
                const bookingUpdate = await db.collection('bookings').updateOne(
                    {
                        _id: new ObjectId(tx.bookingId),
                        paymentStatus: { $ne: 'Paid' },
                        status: 'Completed',
                    },
                    {
                        $set: {
                            paymentStatus: 'Paid',
                            paidAt: new Date(),
                            updatedAt: new Date(),
                        },
                    }
                );

                if (bookingUpdate.modifiedCount === 1) {
                    await db.collection('transactions').updateOne(
                        { tranId },
                        {
                            $set: {
                                status: 'Success',
                                valId,
                                bankTranId: validation.bank_tran_id,
                                paymentMethod: validation.card_type,
                                verifiedAt: new Date(),
                                gatewayResponse: validation,
                            },
                        }
                    );

                    verifiedSuccess = true;
                } else {
                    await db.collection('transactions').updateOne(
                        { tranId },
                        {
                            $set: {
                                status: 'Failed',
                                failureReason: 'Booking already paid or not completed.',
                            },
                        }
                    );
                }
            } else {
                await db.collection('transactions').updateOne(
                    { tranId },
                    {
                        $set: {
                            status: 'Failed',
                            gatewayResponse: validation,
                            updatedAt: new Date(),
                        },
                    }
                );
            }
        }

        const frontend =
            process.env.FRONTEND_URL || 'http://localhost:3000';

        return res.redirect(
            `${frontend}/dashboard/customer/bookings?payment=${
                verifiedSuccess ? 'success' : 'failed'
            }`
        );

    } catch (error) {
        console.error('Payment verification:', error);
        return res.status(500).send('Payment verification failed');
    }
}

router.post('/success', verifyAndUpdate);
router.post('/ipn', verifyAndUpdate);

// =====================================
// FAILED PAYMENT
// =====================================

router.post('/fail', async (req, res) => {
    try {
        const db = await connectDB();

        await db.collection('transactions').updateOne(
            { tranId: req.body.tran_id, status: 'Pending' },
            {
                $set: {
                    status: 'Failed',
                    updatedAt: new Date(),
                },
            }
        );

        return res.redirect(
            `${process.env.FRONTEND_URL || 'http://localhost:3000'}/dashboard/customer/bookings?payment=failed`
        );
    } catch (error) {
        console.error('Payment fail callback:', error);
        return res.status(500).send('Payment failed');
    }
});

// =====================================
// CANCEL PAYMENT
// =====================================

router.post('/cancel', async (req, res) => {
    try {
        const db = await connectDB();

        await db.collection('transactions').updateOne(
            { tranId: req.body.tran_id, status: 'Pending' },
            {
                $set: {
                    status: 'Cancelled',
                    updatedAt: new Date(),
                },
            }
        );

        return res.redirect(
            `${process.env.FRONTEND_URL || 'http://localhost:3000'}/dashboard/customer/bookings?payment=cancelled`
        );
    } catch (error) {
        console.error('Payment cancel callback:', error);
        return res.status(500).send('Payment cancellation failed');
    }
});

// =====================================
// PAYMENT HISTORY
// =====================================

router.get(
    '/history',
    verifyJWT(['customer', 'manager', 'admin']),
    async (req, res) => {
        try {
            const db = await connectDB();

            const filter =
                req.user.role === 'admin'
                    ? {}
                    : req.user.role === 'manager'
                        ? { managerId: req.user.id }
                        : { customerId: req.user.id };

            const transactions = await db
                .collection('transactions')
                .find(filter)
                .sort({ createdAt: -1 })
                .limit(100)
                .toArray();

            return res.json({
                success: true,
                transactions,
            });
        } catch (error) {
            console.error('Payment history:', error);

            return res.status(500).json({
                success: false,
                message: 'Failed to load payment history.',
            });
        }
    }
);

export default router;
