const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/auth');
const ticketController = require('../controllers/ticketController');

// Employee routes
router.post('/', auth, ticketController.createTicket);
router.get('/my', auth, ticketController.getMyTickets);

// Admin inbox routes
router.get('/', auth, requireAdmin, ticketController.getAllTickets);
router.patch('/:id/status', auth, requireAdmin, ticketController.updateTicketStatus);

// Shared conversation routes (owner or admin)
router.get('/:id', auth, ticketController.getTicketDetails);
router.post('/:id/messages', auth, ticketController.addMessage);

module.exports = router;
