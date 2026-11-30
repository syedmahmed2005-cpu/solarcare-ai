// File upload middleware (multer, kept in memory, then sent to Cloudinary).
// Payment screenshots (orders module, one file) and job photos (technician interface,
// up to 5 per upload): JPG/PNG/WebP up to 5 MB each.
import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const DOCUMENT_TYPES = ['application/pdf', 'text/plain', 'text/markdown'];
export const MAX_IMAGE_MB = 5;
export const MAX_DOCUMENT_MB = 10;

export const MAX_PHOTOS_PER_UPLOAD = 5;

// Accepts JPG, PNG and WebP only.
function imageFilter(req, file, cb) {
  if (IMAGE_TYPES.includes(file.mimetype)) return cb(null, true);
  cb(ApiError.badRequest('Please upload a JPG, PNG or WebP image', [{ field: file.fieldname, message: 'Only JPG, PNG or WebP images are allowed' }]));
}

// One image (payment screenshot).
export const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_MB * 1024 * 1024, files: 1 },
  fileFilter: imageFilter,
});

// Several images (installation / service photos).
export const uploadPhotos = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_MB * 1024 * 1024, files: MAX_PHOTOS_PER_UPLOAD },
  fileFilter: imageFilter,
});

// One PDF, plain-text or Markdown knowledge-base document.
export const uploadDocument = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_DOCUMENT_MB * 1024 * 1024, files: 1 },
  fileFilter(req, file, cb) {
    const markdownByName = file.originalname.toLowerCase().endsWith('.md');
    if (DOCUMENT_TYPES.includes(file.mimetype) || markdownByName) return cb(null, true);
    cb(ApiError.badRequest('Please upload a PDF, TXT or Markdown file', [{ field: file.fieldname, message: 'Only PDF, TXT and Markdown files are allowed' }]));
  },
});
