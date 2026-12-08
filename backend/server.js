const { loadSecrets } = require('./config/secrets');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const fs = require('fs');
const cron = require('node-cron');
require('dotenv').config();
require('./config/db');

const { apiLimiter } = require('./middleware/rateLimit');
const { webhook } = require('./controllers/paymentController');

const authRoutes = require('./routes/auth');
const menuRoutes = require('./routes/menu');
const orderRoutes = require('./routes/orders');
const otpRoutes = require('./routes/otp');
const reportRoutes = require('./routes/reports');
const preorderRoutes = require('./routes/preorder');
const customerRoutes = require('./routes/customers');
const preorderGroupRoutes = require('./routes/preorderGroups');
const quantityRoutes = require('./routes/quantity');
const slotRoutes = require('./routes/slots');
const paymentRoutes = require('./routes/payment');
const kitchenRoutes = require('./routes/kitchen');
const tvRoutes = require('./routes/tv');
const feedbackRoutes = require('./routes/feedback');
const mealPlanRoutes = require('./routes/mealPlans');
const { midnightReset } = require('./controllers/quantityController');
const { checkLiveMenuTiming } = require('./controllers/preorderGroupController');
const { cancelAbandonedOrders } = require('./controllers/orderController');
const {
  confirmTomorrowMeals,
  applyNoShowPenalties,
  completeFinishedSubscriptions,
} = require('./controllers/mealPlanController');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // behind a reverse proxy / load balancer

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        // Razorpay Checkout is loaded by the web frontend.
        'script-src': ["'self'", 'https://checkout.razorpay.com'],
        'frame-src': ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
        'connect-src': ["'self'", 'https://*.razorpay.com', 'https://lumberjack.razorpay.com'],
        'img-src': ["'self'", 'data:', 'https:'],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

// CORS: explicit allowlist. Mobile app (no Origin header) is always allowed.
const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
app.use(
  cors({
    origin(origin, cb) {
      if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
      return cb(new Error('Not allowed by CORS'));
    },
  })
);

// Razorpay webhook needs the raw body for signature verification - mount BEFORE express.json().
app.post('/api/payment/webhook', express.raw({ type: 'application/json' }), webhook);

app.use(express.json({ limit: '100kb' }));
app.use('/api', apiLimiter);

app.use('/api/auth', authRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/otp', otpRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/preorder', preorderRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/preorder-groups', preorderGroupRoutes);
app.use('/api/quantity', quantityRoutes);
app.use('/api/slots', slotRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/kitchen', kitchenRoutes);
app.use('/api/tv', tvRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/meal-plans', mealPlanRoutes);

app.get('/api/health', (_req, res) => res.json({ ok: true }));

// In PM2 cluster mode, only worker 0 should run scheduled jobs so crons don't
// execute twice simultaneously across instances. (When running standalone via
// `node server.js`, NODE_APP_INSTANCE is undefined, so crons still run.)
const isPrimaryCronWorker =
  !process.env.NODE_APP_INSTANCE || process.env.NODE_APP_INSTANCE === '0';

if (isPrimaryCronWorker) {
  // Midnight IST reset - timezone matters here.
  cron.schedule('0 0 * * *', () => {
    console.log('Running midnight quantity reset...');
    Promise.resolve(midnightReset()).catch((err) =>
      console.error('midnightReset cron error:', err)
    );
  }, { timezone: 'Asia/Kolkata' });

  // Live-menu window check, every minute. (The tick interval is timezone-agnostic;
  // IST handling lives inside checkLiveMenuTiming.) A simple guard prevents
  // overlapping runs if one ever takes longer than 60s.
  let liveCheckRunning = false;
  cron.schedule('* * * * *', async () => {
    if (liveCheckRunning) return;
    liveCheckRunning = true;
    try {
      await checkLiveMenuTiming();
    } catch (err) {
      console.error('checkLiveMenuTiming cron error:', err);
    } finally {
      liveCheckRunning = false;
    }
  });

  // Auto-cancel orders left in 'pending' payment for 30+ minutes (tab closed
  // mid-checkout, app killed before Razorpay resolved either way), restoring
  // any stock they'd reserved. A guard prevents overlapping runs if one ever
  // takes longer than 15 minutes.
  let abandonedCancelRunning = false;
  cron.schedule('*/15 * * * *', async () => {
    if (abandonedCancelRunning) return;
    abandonedCancelRunning = true;
    try {
      const count = await cancelAbandonedOrders();
      if (count > 0) console.log(`Auto-cancelled ${count} abandoned order(s)`);
    } catch (err) {
      console.error('cancelAbandonedOrders cron error:', err);
    } finally {
      abandonedCancelRunning = false;
    }
  });

  // Meal plan lifecycle crons — expressed directly in IST via the timezone
  // option (same as the midnight quantity reset above), not converted to UTC
  // by hand: the brief given for these specified "21:00 IST" as a 6-field UTC
  // cron string with an hour field of 30, which isn't a valid hour and would
  // fail node-cron's own validation — writing the IST time directly sidesteps
  // that conversion entirely rather than trying to get the arithmetic right.
  let confirmMealsRunning = false;
  cron.schedule('0 6 * * *', async () => {
    if (confirmMealsRunning) return;
    confirmMealsRunning = true;
    try {
      await confirmTomorrowMeals();
    } catch (err) {
      console.error('confirmTomorrowMeals cron error:', err);
    } finally {
      confirmMealsRunning = false;
    }
  }, { timezone: 'Asia/Kolkata' });

  let noShowRunning = false;
  cron.schedule('59 23 * * *', async () => {
    if (noShowRunning) return;
    noShowRunning = true;
    try {
      await applyNoShowPenalties();
    } catch (err) {
      console.error('applyNoShowPenalties cron error:', err);
    } finally {
      noShowRunning = false;
    }
  }, { timezone: 'Asia/Kolkata' });

  let completeSubsRunning = false;
  cron.schedule('1 0 * * *', async () => {
    if (completeSubsRunning) return;
    completeSubsRunning = true;
    try {
      await completeFinishedSubscriptions();
    } catch (err) {
      console.error('completeFinishedSubscriptions cron error:', err);
    } finally {
      completeSubsRunning = false;
    }
  }, { timezone: 'Asia/Kolkata' });
}

// Static web frontend (optional). Never serve source maps.
const buildDir = path.join(__dirname, '../frontend/build');
if (fs.existsSync(buildDir)) {
  // Block source maps outright.
  app.use((req, res, next) => {
    if (req.path.endsWith('.map')) return res.status(404).end();
    next();
  });
  app.use(
    express.static(buildDir, {
      etag: false,
      lastModified: false,
      setHeaders: (res) => res.setHeader('Cache-Control', 'no-store'),
    })
  );
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
    if (req.path.endsWith('.map')) return res.status(404).end();
    res.sendFile(path.join(buildDir, 'index.html'));
  });
}

// 404 for unmatched API routes
app.use('/api', (_req, res) => res.status(404).json({ message: 'Not found' }));

// Central error handler - never leak internals.
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err && err.message === 'Not allowed by CORS') {
    return res.status(403).json({ message: 'Origin not allowed' });
  }
  if (err && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) {
    return res.status(400).json({ message: 'Invalid request body' });
  }
  console.error('Unhandled error:', err);
  res.status(500).json({ message: 'Something went wrong' });
});

const PORT = process.env.PORT || 3001;

loadSecrets().then(() => {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}).catch(err => {
  console.error('Failed to load secrets:', err);
  process.exit(1);
});