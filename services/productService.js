import Product from '../models/product.model.js';
import cloudinary from '../config/cloudinary.config.js';
import mongoose from 'mongoose';

/**
 * Product Service - Handles all business logic for products
 * Includes Cloudinary image upload integration and proper error handling
 */

async function uploadImagesToCloudinary(files, folder = 'products') {
    if (!files || files.length === 0) return [];

    try {
        const uploadPromises = files.map(file => {
            return new Promise((resolve, reject) => {
                const uploadStream = cloudinary.uploader.upload_stream(
                    {
                        resource_type: 'image',
                        folder: folder,
                        transformation: [
                            { width: 1000, height: 1000, crop: 'limit' },
                            { quality: 'auto' },
                            { format: 'auto' }
                        ]
                    },
                    (error, result) => {
                        if (error) reject(new Error(`Image upload failed: ${error.message}`));
                        else resolve(result.secure_url);
                    }
                );
                uploadStream.end(file.buffer);
            });
        });

        const imageUrls = await Promise.all(uploadPromises);
        return imageUrls.filter(url => url);
    } catch (error) {
        console.error('Error uploading images to Cloudinary:', error);
        throw new Error('Failed to upload images. Please try again.', { cause: error });
    }
}

async function deleteImagesFromCloudinary(imageUrls) {
    if (!imageUrls || imageUrls.length === 0) return;

    try {
        const deletePromises = imageUrls.filter((url) => url.includes('res.cloudinary.com')).map(async (url) => {
            const publicId = url.split('/').slice(-2).join('/').split('.')[0];
            return cloudinary.uploader.destroy(publicId);
        });
        await Promise.all(deletePromises);
    } catch (error) {
        console.error('Error deleting images from Cloudinary:', error);
    }
}

// An error that the error handler turns into this HTTP status
function httpError(statusCode, message) {
    return Object.assign(new Error(message), { statusCode });
}

// Form uploads send every field as text, JSON sends real numbers. Accept both.
function toPrice(value) {
    const price = Number(value);
    if (value === '' || !Number.isFinite(price) || price < 0) throw httpError(400, 'Price must be a positive number');
    return price;
}

function toStock(value) {
    const stock = Number(value);
    if (value === '' || !Number.isInteger(stock) || stock < 0) throw httpError(400, 'Stock must be a non-negative integer');
    return stock;
}

// Uploaded files win. Otherwise the client may send image links.
function toImageUrls(images) {
    const list = [].concat(images ?? []).filter(Boolean);
    if (!list.every((url) => typeof url === 'string' && /^https?:\/\//.test(url))) {
        throw httpError(400, 'Images must be http or https links');
    }
    return list;
}

function isValidObjectId(id) {
    return mongoose.Types.ObjectId.isValid(id);
}

const productService = {
    // Create product
    async createProduct(data = {}, files) {
        const { title, description, price, stock = 0, images } = data;
        if (!title || !description || price === undefined) {
            throw httpError(400, 'Title, description, and price are required fields');
        }
        // Check everything before uploading, so a bad request leaves no images behind
        const fields = { title, description, price: toPrice(price), stock: toStock(stock), images: toImageUrls(images) };
        if (files?.length) fields.images = await uploadImagesToCloudinary(files);
        return Product.create(fields);
    },

    async getProducts(options = {}) {
        const { limit = 50, skip = 0, sort = { createdAt: -1 }, filter = {} } = options;
        return Product.find(filter).sort(sort).limit(Number(limit)).skip(Number(skip)).lean();
    },

    async getProductById(id) {
        if (!isValidObjectId(id)) throw new Error('Invalid product ID format');
        return Product.findById(id).lean();
    },

    async updateProduct(id, data = {}, files) {
        if (!isValidObjectId(id)) throw new Error('Invalid product ID format');
        const existing = await Product.findById(id);
        if (!existing) return null;

        const update = {};
        for (const field of ['title', 'description']) if (data[field] !== undefined) update[field] = data[field];
        if (data.price !== undefined) update.price = toPrice(data.price);
        if (data.stock !== undefined) update.stock = toStock(data.stock);
        if (data.images !== undefined) update.images = toImageUrls(data.images);

        if (files?.length) {
            update.images = await uploadImagesToCloudinary(files);
            deleteImagesFromCloudinary(existing.images).catch(console.error);
        }

        return Product.findByIdAndUpdate(id, { $set: update }, { returnDocument: 'after', runValidators: true });
    },

    async deleteProduct(id) {
        if (!isValidObjectId(id)) throw new Error('Invalid product ID format');
        const product = await Product.findByIdAndDelete(id);
        if (product && product.images && product.images.length > 0) deleteImagesFromCloudinary(product.images).catch(console.error);
        return product;
    },

    async searchProducts(searchTerm, options = {}) {
        const { limit = 20, skip = 0 } = options;
        return Product.find({ $text: { $search: searchTerm } })
            .sort({ score: { $meta: 'textScore' } })
            .limit(Number(limit))
            .skip(Number(skip))
            .lean();
    },

    async getProductsByPriceRange(minPrice, maxPrice, options = {}) {
        const { limit = 20, skip = 0 } = options;
        return Product.findByPriceRange(minPrice, maxPrice).limit(Number(limit)).skip(Number(skip)).lean();
    },

    // **Stock management**
    // One atomic update, not read-then-save: two orders at the same moment
    // can never both take the last item.
    async increaseStock(productId, quantity) {
        if (!isValidObjectId(productId)) throw new Error('Invalid product ID');
        return Product.findByIdAndUpdate(productId, { $inc: { stock: quantity } }, { returnDocument: 'after' });
    },

    async decreaseStock(productId, quantity) {
        if (!isValidObjectId(productId)) throw new Error('Invalid product ID');
        const product = await Product.findOneAndUpdate(
            { _id: productId, stock: { $gte: quantity } },
            { $inc: { stock: -quantity } },
            { returnDocument: 'after' }
        );
        if (product) return product;
        if (await Product.exists({ _id: productId })) throw httpError(409, 'Insufficient stock');
        return null;
    }
};

export default productService;
