const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requireRole, requirePageAccess } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const feedbackController = require('../controllers/feedbackController');

router.post('/', auth, requireRole('customer'), validate(schemas.submitFeedback), feedbackController.submitFeedback);
router.get('/my', auth, requireRole('customer'), feedbackController.getMyFeedback);

router.post('/subsidy', auth, requireRole('customer'), validate(schemas.submitSubsidyFeedback), feedbackController.submitSubsidyFeedback);
router.get('/subsidy/my', auth, requireRole('customer'), feedbackController.getMySubsidyFeedback);

router.get('/all', auth, requirePageAccess('/admin:feedback'), validate(schemas.allFeedback), feedbackController.getAllFeedback);
router.get('/summary', auth, requirePageAccess('/admin:feedback'), feedbackController.getFeedbackSummary);

router.get('/subsidy/all', auth, requirePageAccess('/admin:feedback'), validate(schemas.allFeedback), feedbackController.getAllSubsidyFeedback);
router.get('/subsidy/summary', auth, requirePageAccess('/admin:feedback'), feedbackController.getSubsidyFeedbackSummary);

module.exports = router;
