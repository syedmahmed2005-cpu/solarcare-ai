// Cloudinary client for file uploads (orders module: payment proofs; later photos and
// manuals) and a helper that uploads an in-memory file.
import { v2 as cloudinary } from 'cloudinary';
import { config } from './env.js';

cloudinary.config({
  cloud_name: config.cloudinary.cloudName,
  api_key: config.cloudinary.apiKey,
  api_secret: config.cloudinary.apiSecret,
  secure: true,
});

// Uploads a file held in memory (from multer) to Cloudinary.
export function uploadBuffer(buffer, options = {}) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({ resource_type: 'image', ...options }, (err, result) => {
      if (err) reject(new Error(err.message || 'Upload to Cloudinary failed'));
      else resolve(result);
    });
    stream.end(buffer);
  });
}

export default cloudinary;
