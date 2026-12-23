const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/auth');
const inv = require('../controllers/inventoryController');

// All inventory routes require admin auth
router.use(auth, requireAdmin);

// Summary & expense breakdown
router.get('/summary', inv.getSummary);

// Stock items (Quantity remaining)
router.get('/items', inv.getItems);
router.post('/items', inv.createItem);
router.put('/items/:id', inv.updateItem);
router.delete('/items/:id', inv.deleteItem);

// Weekly purchases (Meat / Grocery / etc. expenses)
router.get('/purchases', inv.getPurchases);
router.post('/purchases', inv.createPurchase);
router.delete('/purchases/:id', inv.deletePurchase);

// Food preparing & kitchen usage logs
router.get('/usage', inv.getUsage);
router.post('/usage', inv.createUsage);
router.delete('/usage/:id', inv.deleteUsage);

module.exports = router;
