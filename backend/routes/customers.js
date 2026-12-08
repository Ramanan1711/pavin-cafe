const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/auth');
const { getAllCustomers } = require('../controllers/customerController');

router.get('/', auth, requireAdmin, getAllCustomers);

module.exports = router;
