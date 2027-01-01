
import express from 'express';
import { ObjectId } from 'mongodb';

import connectDB from '../config/db.js';
import verifyJWT from '../middleware/verifyJWT.js';

const router = express.Router();

router.get('/', async (_req, res) => {
    try {
        const db = await connectDB();

        const categories = await db
            .collection('categories')
            .find({ isActive: { $ne: false } })
            .sort({ name: 1 })
            .toArray();

        res.json({
            success: true,
            categories,
        });

    } catch (e) {
        res.status(500).json({
            success: false,
            message: 'Could not load categories.',
        });
    }
});

router.post('/', verifyJWT(['admin']), async (req, res) => {
    try {
        const {
            name,
            description = '',
            image = '',
        } = req.body;

        if (!name?.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Category name is required.',
            });
        }

        const db = await connectDB();

        const doc = {
            name: name.trim(),
            description: String(description).trim(),
            image,
            isActive: true,
            createdAt: new Date(),
            updatedAt: new Date(),
        };

        const result = await db
            .collection('categories')
            .insertOne(doc);

        res.status(201).json({
            success: true,
            category: {
                ...doc,
                _id: result.insertedId,
            },
        });

    } catch (e) {
        res.status(500).json({
            success: false,
            message: 'Could not create category.',
        });
    }
});

router.patch('/:id', verifyJWT(['admin']), async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid category ID.',
            });
        }

        const {
            name,
            description,
            image,
            isActive,
        } = req.body;

        const update = {
            updatedAt: new Date(),
        };

        if (name !== undefined) {
            if (!name.trim()) {
                return res.status(400).json({
                    success: false,
                    message: 'Name cannot be empty.',
                });
            }

            update.name = name.trim();
        }

        if (description !== undefined) {
            update.description = String(description).trim();
        }

        if (image !== undefined) {
            update.image = image;
        }

        if (typeof isActive === 'boolean') {
            update.isActive = isActive;
        }

        const db = await connectDB();

        const result = await db
            .collection('categories')
            .updateOne(
                { _id: new ObjectId(req.params.id) },
                { $set: update }
            );

        if (!result.matchedCount) {
            return res.status(404).json({
                success: false,
                message: 'Category not found.',
            });
        }

        res.json({
            success: true,
            message: 'Category updated.',
        });

    } catch (e) {
        res.status(500).json({
            success: false,
            message: 'Could not update category.',
        });
    }
});

router.delete('/:id', verifyJWT(['admin']), async (req, res) => {
    try {
        if (!ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid category ID.',
            });
        }

        const db = await connectDB();

        const used = await db
            .collection('cateringPackages')
            .countDocuments({
                category: (
                    await db
                        .collection('categories')
                        .findOne({
                            _id: new ObjectId(req.params.id),
                        })
                )?.name || '__missing__',
            });

        if (used) {
            return res.status(409).json({
                success: false,
                message:
                    'This category is used by packages. Deactivate it instead.',
            });
        }

        const result = await db
            .collection('categories')
            .deleteOne({
                _id: new ObjectId(req.params.id),
            });

        if (!result.deletedCount) {
            return res.status(404).json({
                success: false,
                message: 'Category not found.',
            });
        }

        res.json({
            success: true,
            message: 'Category deleted.',
        });

    } catch (e) {
        res.status(500).json({
            success: false,
            message: 'Could not delete category.',
        });
    }
});

export default router;
