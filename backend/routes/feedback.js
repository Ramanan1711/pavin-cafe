const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requireRole, requireAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const feedbackController = require('../controllers/feedbackController');

router.post('/', auth, requireRole('customer'), validate(schemas.submitFeedback), feedbackController.submitFeedback);
router.get('/my', auth, requireRole('customer'), feedbackController.getMyFeedback);

router.get('/all', auth, requireAdmin, validate(schemas.allFeedback), feedbackController.getAllFeedback);
router.get('/summary', auth, requireAdmin, feedbackController.getFeedbackSummary);

module.exports = router;
