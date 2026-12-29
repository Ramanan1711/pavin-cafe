const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requireStaff, requireRole, requirePageAccess, requireSuperAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const orderController = require('../controllers/orderController');
const adminOrderController = require('../controllers/adminOrderController');
const reportController = require('../controllers/reportController');

router.post('/', auth, validate(schemas.placeOrder), orderController.placeOrder);
router.get('/my', auth, orderController.getMyOrders);
router.post('/:id/cancel', auth, requireRole('customer'), validate(schemas.idParam), orderController.cancelOrder);

router.get('/all', auth, requireStaff, orderController.getAllOrders);
router.get('/kot', auth, requireStaff, orderController.getKOT);
router.post('/clear-kot', auth, requireRole('admin', 'kitchen', 'tv'), orderController.clearKOT);
router.patch('/:id/status', auth, requireStaff, validate(schemas.orderStatus), orderController.updateOrderStatus);
router.get('/scan/:token', auth, requireStaff, validate(schemas.scanToken), orderController.scanOrder);
router.patch('/:id/deliver', auth, requireStaff, validate(schemas.idParam), orderController.markDelivered);

router.get('/reports/daily', auth, requirePageAccess('/admin:reports'), validate(schemas.dailyReport), reportController.dailyReport);
router.get('/reports/weekly', auth, requirePageAccess('/admin:reports'), validate(schemas.weeklyReport), reportController.weeklyReport);
router.get('/reports/monthly', auth, requirePageAccess('/admin:reports'), validate(schemas.monthlyReport), reportController.monthlyReport);
router.get('/reports/items', auth, requirePageAccess('/admin:reports'), validate(schemas.itemsReport), reportController.itemsReport);
router.get('/reports/meal-plans', auth, requirePageAccess('/admin:reports', '/meal-plans:reports'), validate(schemas.mealPlanReport), reportController.getMealPlanReport);

router.post('/admin-orders', auth, requirePageAccess('/admin-orders'), validate(schemas.createAdminOrder), adminOrderController.createAdminOrder);
router.get('/admin-orders', auth, requirePageAccess('/admin-orders'), adminOrderController.listAdminOrders);
router.get('/admin-orders/scan/:token', auth, requireStaff, validate(schemas.scanToken), adminOrderController.scanAdminOrder);
router.patch('/admin-orders/:id/status', auth, requireStaff, validate(schemas.orderStatus), adminOrderController.updateAdminOrderStatus);
router.post('/admin-orders/:id/collect', auth, requireStaff, validate(schemas.idParam), adminOrderController.collectAdminOrder);
router.post('/admin-orders/:id/generate-invoice', auth, requireSuperAdmin, validate(schemas.idParam), adminOrderController.generateAdminOrderInvoice);
router.post('/admin-orders/:id/approve-invoice', auth, requireSuperAdmin, validate(schemas.idParam), adminOrderController.approveAdminOrderInvoice);

router.get('/:id/details', auth, validate(schemas.idParam), orderController.getOrderDetails);

module.exports = router;
