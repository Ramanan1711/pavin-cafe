const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requirePageAccess } = require('../middleware/auth');
const inv = require('../controllers/inventoryController');

// All inventory routes require admin auth + /inventory permission
router.use(auth, requirePageAccess('/inventory'));

// Summary & expense breakdown
router.get('/summary', inv.getSummary);
router.get('/insights', inv.getInsights);

// Stock items (Quantity remaining)
router.get('/items', inv.getItems);
router.post('/items', inv.createItem);
router.put('/items/:id', inv.updateItem);
router.delete('/items/:id', inv.deleteItem);

// Weekly purchases (Meat / Grocery / etc. expenses)
router.get('/purchases', inv.getPurchases);
router.post('/purchases', inv.createPurchase);
router.post('/purchases/bulk', inv.createBulkPurchase);
router.delete('/purchases/:id', inv.deletePurchase);

// Food preparing & kitchen usage logs
router.get('/usage', inv.getUsage);
router.post('/usage', inv.createUsage);
router.delete('/usage/:id', inv.deleteUsage);

// Daily recipe templates
router.get('/recipes', inv.getRecipes);
router.post('/recipes', inv.createRecipe);
router.put('/recipes/:id', inv.updateRecipe);
router.delete('/recipes/:id', inv.deleteRecipe);
router.post('/recipes/:id/apply', inv.applyRecipe);

// Menu item -> inventory links (auto-deduction on order completion)
router.get('/menu-links', inv.getMenuLinks);
router.put('/menu-links/:menuItemId', inv.saveMenuLinks);

module.exports = router;
