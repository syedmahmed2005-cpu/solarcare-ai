// File upload middleware (multer, kept in memory, then sent to Cloudinary).
// Used by the orders module for payment screenshots: JPG/PNG/WebP up to 5 MB.
import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_MB = 5;

export const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_MB * 1024 * 1024, files: 1 },
  fileFilter(req, file, cb) {
    if (IMAGE_TYPES.includes(file.mimetype)) return cb(null, true);
    cb(ApiError.badRequest('Please upload a JPG, PNG or WebP image', [{ field: file.fieldname, message: 'Only JPG, PNG or WebP images are allowed' }]));
  },
});
