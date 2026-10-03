import { Router } from 'express';
import { createPlaceholderController } from '../controllers/placeholderController.js';

export function createResourceRouter(resource) { const router = Router(); const controller = createPlaceholderController(resource); router.route('/').get(controller.list).post(controller.create); router.route('/:id').get(controller.getById).put(controller.update).delete(controller.remove); return router; }
