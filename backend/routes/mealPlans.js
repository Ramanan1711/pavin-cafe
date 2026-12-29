const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requirePageAccess, requireRole } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const mealPlanController = require('../controllers/mealPlanController');

// GET /floors is genuinely public (no token needed) - the subscribe form's
// floor dropdown should work the instant the page loads, not depend on
// whatever auth state happens to already be in place. It's registered ahead
// of `router.use(auth)` below so it never hits that middleware at all.
router.get('/floors', mealPlanController.getActiveFloors);

// Every other meal-plan route needs a logged-in user; which roles beyond
// that are allowed is set per route below. Literal-path customer routes
// (/available, /my-subscriptions, /my-wallet) are registered before the
// admin /:id routes on purpose — Express tries routes in registration
// order, and /:id would otherwise swallow e.g. "/available" as
// id="available" before it ever reaches the real handler. (/floors/all,
// /floors/:id etc. below don't actually share /:id's single-segment shape,
// so they're not at risk of this specific collision either way, but they're
// still grouped up here for clarity.)
router.use(auth);

// --- Admin: Meal Plan Floors ---
router.get('/floors/all', requirePageAccess('/meal-plans:floors'), mealPlanController.getAllFloors);
router.post('/floors', requirePageAccess('/meal-plans:floors'), validate(schemas.createMealPlanFloor), mealPlanController.createFloor);
router.put('/floors/:id', requirePageAccess('/meal-plans:floors'), validate(schemas.updateMealPlanFloor), mealPlanController.updateFloor);
router.delete('/floors/:id', requirePageAccess('/meal-plans:floors'), validate(schemas.idParam), mealPlanController.deleteFloor);

// --- Admin: Manual Add Subscriber ---
router.get('/users/lookup', requirePageAccess('/meal-plans:subscribers'), validate(schemas.lookupUserByEmail), mealPlanController.lookupUserByEmail);

// --- Customer (Phase 2) ---
router.get('/available', mealPlanController.getAvailablePlans);
router.get('/my-subscriptions', requireRole('customer'), mealPlanController.getMySubscriptions);
router.get('/my-wallet', requireRole('customer'), mealPlanController.getMyWallet);
router.post('/my-wallet/recharge', requireRole('customer'), validate(schemas.rechargeWallet), mealPlanController.rechargeWallet);
router.post('/my-wallet/verify-recharge', requireRole('customer'), validate(schemas.verifyWalletRecharge), mealPlanController.verifyWalletRecharge);
router.post('/:id/subscribe', requireRole('customer'), validate(schemas.subscribeMealPlan), mealPlanController.subscribeMealPlan);
router.post(
  '/subscriptions/:id/verify-payment',
  requireRole('customer'),
  validate(schemas.verifyMealPlanPayment),
  mealPlanController.verifyMealPlanPayment
);

// --- Customer (Phase 3) ---
router.get('/today-meal', requireRole('customer'), mealPlanController.getTodayMeal);
router.post('/days/:id/opt-out', requireRole('customer'), validate(schemas.idParam), mealPlanController.optOutMealDay);
router.get('/days/:id/qr', requireRole('customer'), validate(schemas.idParam), mealPlanController.getMealDayQR);

// --- Kitchen/admin (Phase 3) ---
router.post('/scan/:token', requireRole('kitchen', 'admin'), validate(schemas.scanToken), mealPlanController.scanMealDay);
router.get('/today-stats', requireRole('kitchen', 'admin'), mealPlanController.getTodayMealStats);

// --- Admin (Phase 1) ---
router.get('/admin/wallet-overview', requirePageAccess('/meal-plans:wallet'), mealPlanController.getWalletOverview);
router.post('/admin/wallet-adjust', requirePageAccess('/meal-plans:wallet'), mealPlanController.adjustUserWallet);
router.get('/admin/subscriptions/:subId/days', requirePageAccess('/meal-plans:subscribers'), mealPlanController.getSubscriptionDaysAdmin);
router.patch('/admin/days/:dayId/status', requirePageAccess('/meal-plans:subscribers'), mealPlanController.overrideMealDayStatus);
router.post('/', requirePageAccess('/meal-plans:create'), validate(schemas.mealPlan), mealPlanController.createMealPlan);
router.get('/', requirePageAccess('/meal-plans'), mealPlanController.getAllMealPlans);
router.get('/:id', requirePageAccess('/meal-plans'), validate(schemas.idParam), mealPlanController.getMealPlan);
router.put('/:id', requirePageAccess('/meal-plans:active'), validate(schemas.updateMealPlan), mealPlanController.updateMealPlan);
router.patch('/:id/toggle', requirePageAccess('/meal-plans:active'), validate(schemas.idParam), mealPlanController.toggleMealPlan);
router.delete('/:id', requirePageAccess('/meal-plans:active'), validate(schemas.idParam), mealPlanController.deleteMealPlan);
router.get('/:id/subscriptions', requirePageAccess('/meal-plans:subscribers'), validate(schemas.idParam), mealPlanController.getPlanSubscriptions);
router.post(
  '/:planId/manual-subscribe',
  requirePageAccess('/meal-plans:subscribers'),
  validate(schemas.manualAddSubscriber),
  mealPlanController.manualAddSubscriber
);
router.get('/reports/all/summary', requirePageAccess('/meal-plans:reports'), mealPlanController.getReportSummaryAll);
router.get('/reports/all/employee-wise', requirePageAccess('/meal-plans:reports'), mealPlanController.getReportEmployeeWiseAll);
router.get('/reports/all/day-wise', requirePageAccess('/meal-plans:reports'), mealPlanController.getReportDayWiseAll);
router.get('/:id/report/summary', requirePageAccess('/meal-plans:reports'), validate(schemas.idParam), mealPlanController.getReportSummary);
router.get('/:id/report/employee-wise', requirePageAccess('/meal-plans:reports'), validate(schemas.idParam), mealPlanController.getReportEmployeeWise);
router.get('/:id/report/day-wise', requirePageAccess('/meal-plans:reports'), validate(schemas.idParam), mealPlanController.getReportDayWise);

module.exports = router;
