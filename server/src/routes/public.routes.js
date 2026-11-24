import { Router } from 'express';
import { listPackages, getPackage, publicSettings, estimatorConfig, runEstimate } from '../controllers/public.controller.js';
import { validate } from '../middleware/validate.js';
import { estimateSchema } from '../validators/quote.schemas.js';

const router = Router();

router.get('/packages', listPackages);
router.get('/packages/:id', getPackage);
router.get('/settings/public', publicSettings);
router.get('/estimator/config', estimatorConfig);
router.post('/estimator/estimate', validate(estimateSchema), runEstimate);

export default router;
