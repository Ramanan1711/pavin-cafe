const { z } = require('zod');

const id = z.coerce.number().int().positive();
const idParam = z.object({ id });

const email = z.string().trim().toLowerCase().email().max(120);
const password = z.string().min(8).max(200);
const name = z.string().trim().min(1).max(100);
// E.164-ish: optional +, 8-15 digits
const phone = z.string().trim().regex(/^\+?[1-9]\d{7,14}$/, 'Invalid phone number');
const otp = z.string().trim().regex(/^\d{4,8}$/, 'Invalid OTP');
const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
// Permissive on purpose — the frontend always sends a fully offset-qualified
// value (e.g. "2026-10-15T14:30:00+05:30") precisely so this never has to
// guess a timezone; this just rejects garbage, not a specific format.
const isoDateTime = z.string().trim().regex(
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/,
  'Expected an ISO datetime string'
);

const orderItems = z
  .array(
    z.object({
      menu_item_id: id,
      quantity: z.coerce.number().int().min(1).max(50),
    })
  )
  .min(1)
  .max(50);

module.exports = {
  idParam,

  signup: { body: z.object({ name, email, password, otp }) },
  sendSignupOtp: { body: z.object({ name, email, password }) },
  login: { body: z.object({ email, password: z.string().min(1).max(200) }) },

  sendResetOtp: { body: z.object({ email }) },
  resetPassword: {
    body: z.object({ email, otp, new_password: z.string().min(6).max(200) }),
  },

  otpSend: { body: z.object({ phone }) },
  otpVerify: { body: z.object({ phone, otp, name: name.optional() }) },

  placeOrder: {
    body: z.object({
      items: orderItems,
      slot_id: id.nullish(),
      slot_name: z.string().trim().max(120).nullish(),
      use_wallet: z.boolean().optional().default(false),
    }),
  },

  placePreorder: {
    body: z.object({
      items: orderItems,
      pickup_date: z.string().trim().max(40).nullish(),
      pickup_slot: z.string().trim().max(120).nullish(),
    }),
  },

  placeGroupPreorder: {
    body: z.object({
      group_id: id,
      items: orderItems,
      slot_id: id.nullish(),
      slot_name: z.string().trim().max(120).nullish(),
    }),
  },

  orderStatus: {
    params: idParam,
    body: z.object({
      status: z.enum(['pending', 'preparing', 'ready', 'completed', 'cancelled']),
    }),
  },

  setQuantity: {
    params: idParam,
    body: z.object({
      daily_quantity: z.coerce.number().int().min(0).max(100000).optional(),
      is_unlimited: z.coerce.boolean().optional(),
    }),
  },

  restock: {
    params: idParam,
    body: z.object({ quantity: z.coerce.number().int().min(1).max(100000) }),
  },

  menuItem: {
    body: z.object({
      name,
      description: z.string().trim().max(500).optional().default(''),
      price: z.coerce.number().nonnegative().max(100000),
      category: z.string().trim().max(50).optional().default(''),
      image_url: z.string().trim().url().max(500).optional().or(z.literal('')).default(''),
    }),
  },

  // No image_url here, unlike menuItem above — the edit form doesn't carry
  // one, and menuItem's `.default('')` would otherwise wipe an item's
  // existing image on every edit.
  updateMenuItem: {
    params: idParam,
    body: z.object({
      name,
      description: z.string().trim().max(500).optional().default(''),
      price: z.coerce.number().nonnegative().max(100000),
      category: z.string().trim().max(50).optional().default(''),
    }),
  },

  paymentCreate: { body: z.object({ order_id: id }) },
  paymentVerify: {
    body: z.object({
      order_id: id,
      razorpay_order_id: z.string().trim().min(1).max(120),
      razorpay_payment_id: z.string().trim().min(1).max(120),
      razorpay_signature: z.string().trim().min(1).max(300),
    }),
  },

  scanToken: { params: z.object({ token: z.string().trim().uuid() }) },

  kitchenPreorderSummary: { query: z.object({ group_id: id }) },

  dailyReport: { query: z.object({ date: isoDate.optional() }) },
  weeklyReport: { query: z.object({ start: isoDate.optional() }) },
  monthlyReport: {
    query: z.object({
      year: z.coerce.number().int().min(2000).max(2100).optional(),
      month: z.coerce.number().int().min(1).max(12).optional(),
    }),
  },
  itemsReport: { query: z.object({ from: isoDate.optional(), to: isoDate.optional() }) },
  mealPlanReport: { query: z.object({ from: isoDate.optional(), to: isoDate.optional() }) },

  submitFeedback: {
    body: z.object({
      order_id: id,
      rating: z.coerce.number().int().min(1).max(5),
      comment: z.string().trim().max(500).optional().or(z.literal('')).default(''),
    }),
  },
  submitSubsidyFeedback: {
    body: z.object({
      subscription_id: id.optional().nullable().default(null),
      rating: z.coerce.number().int().min(1).max(5),
      comment: z.string().trim().max(500).optional().or(z.literal('')).default(''),
    }),
  },
  allFeedback: {
    query: z.object({
      rating: z.coerce.number().int().min(1).max(5).optional(),
      from: isoDate.optional(),
      to: isoDate.optional(),
    }),
  },

  mealPlan: {
    body: z.object({
      name: z.string().trim().min(1).max(255),
      meal_type: z.enum(['lunch', 'dinner']).optional().default('lunch'),
      start_date: isoDate,
      end_date: isoDate,
      meal_days: z.array(isoDate).min(1).max(366),
      customer_price_per_day: z.coerce.number().nonnegative().max(100000),
      employee_subsidy_per_day: z.coerce.number().nonnegative().max(100000),
      penalty_amount: z.coerce.number().nonnegative().max(100000).optional().default(0),
      cutoff_time: z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Expected HH:MM or HH:MM:SS').optional().default('21:00:00'),
      description: z.string().trim().max(2000).optional().default(''),
      subscription_start: isoDateTime.nullish(),
      subscription_end: isoDateTime.nullish(),
    }),
  },
  updateMealPlan: {
    params: idParam,
    body: z.object({
      name: z.string().trim().min(1).max(255),
      meal_type: z.enum(['lunch', 'dinner']).optional().default('lunch'),
      start_date: isoDate,
      end_date: isoDate,
      meal_days: z.array(isoDate).min(1).max(366),
      customer_price_per_day: z.coerce.number().nonnegative().max(100000),
      employee_subsidy_per_day: z.coerce.number().nonnegative().max(100000),
      penalty_amount: z.coerce.number().nonnegative().max(100000).optional().default(0),
      cutoff_time: z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Expected HH:MM or HH:MM:SS').optional().default('21:00:00'),
      description: z.string().trim().max(2000).optional().default(''),
      subscription_start: isoDateTime.nullish(),
      subscription_end: isoDateTime.nullish(),
    }),
  },

  createMealPlanFloor: {
    body: z.object({
      name: z.string().trim().min(1).max(100),
      sort_order: z.coerce.number().int().optional().default(0),
    }),
  },
  updateMealPlanFloor: {
    params: idParam,
    body: z.object({
      name: z.string().trim().min(1).max(100),
      is_active: z.coerce.boolean().optional().default(true),
      sort_order: z.coerce.number().int().optional().default(0),
    }),
  },

  subscribeMealPlan: {
    params: idParam,
    body: z.object({
      name: z.string().trim().min(1).max(255),
      email: z.string().trim().email().max(255),
      phone: z.string().trim().regex(/^\d{10}$/, 'Phone number must be 10 digits'),
      phase: z.enum(['Phase 1', 'Phase 2']),
      pis_id: z.string().trim().min(1).max(100),
      building: z.string().trim().max(100).optional().nullable().default(null),
      floor: z.string().trim().min(1).max(100),
      department: z.string().trim().max(100).optional().nullable().default(null),
      wallet_used: z.coerce.number().nonnegative().max(10000000).optional().default(0),
    }),
  },
  lookupUserByEmail: {
    query: z.object({ email: z.string().trim().email().max(255) }),
  },
  manualAddSubscriber: {
    params: z.object({ planId: id }),
    body: z.object({
      email: z.string().trim().email().max(255),
      pis_id: z.string().trim().min(1).max(100),
      phase: z.enum(['Phase 1', 'Phase 2']),
      floor: z.string().trim().min(1).max(100),
      department: z.string().trim().max(100).optional().nullable().default(null),
      collected_dates: z.array(isoDate).max(366).optional().default([]),
      opted_out_dates: z.array(isoDate).max(366).optional().default([]),
      no_show_dates: z.array(isoDate).max(366).optional().default([]),
    }),
  },

  createAdminOrder: {
    body: z.object({
      order_category: z.enum(['Client', 'Project']).optional().default('Client'),
      client_name: z.string().trim().min(1).max(150),
      member_name: z.string().trim().max(150).optional().or(z.literal('')).default(''),
      member_phone: z.string().trim().max(20).optional().or(z.literal('')).default(''),
      food_type: z.string().trim().min(1).max(50).optional().default('Lunch'),
      quantity_count: z.coerce.number().int().positive().max(10000).optional().default(1),
      admin_name: z.string().trim().min(1).max(150),
      admin_pis: z.string().trim().min(1).max(100),
      admin_phone: z.string().trim().min(1).max(20),
      order_date: isoDate,
      end_date: isoDate.optional(),
      order_dates: z.array(isoDate).min(1).max(60).optional(),
      order_time: z.string().trim().min(1).max(50),
      notes: z.string().trim().max(500).optional().or(z.literal('')).default(''),
      items: z.array(z.object({
        menu_item_id: id,
        quantity: z.coerce.number().int().positive().max(500),
      })).min(1).max(100),
    }),
  },
  createAdminUser: {
    body: z.object({
      name: z.string().trim().min(1).max(150),
      email: z.string().trim().email().max(255),
      phone: z.string().trim().max(20).optional().or(z.literal('')).default(''),
      password: z.string().min(6).max(128),
      role: z.enum(['admin']).optional().default('admin'),
      role_label: z.string().trim().min(1).max(60).optional().default('Admin'),
      allowed_pages: z.array(z.string().trim().min(1).max(80)).max(60).optional(),
    }),
  },
  createAdminRole: {
    body: z.object({
      name: z.string().trim().min(1).max(60),
    }),
  },
  updateAdminPages: {
    params: idParam,
    body: z.object({
      allowed_pages: z.array(z.string().trim().min(1).max(80)).max(60),
      role_label: z.string().trim().min(1).max(60).optional(),
    }),
  },
  resetAdminPassword: {
    params: idParam,
    body: z.object({
      new_password: z.string().min(6).max(128),
    }),
  },
  verifyMealPlanPayment: {
    params: idParam,
    body: z.object({
      razorpay_order_id: z.string().trim().min(1).max(120),
      razorpay_payment_id: z.string().trim().min(1).max(120),
      razorpay_signature: z.string().trim().min(1).max(300),
    }),
  },
  rechargeWallet: {
    body: z.object({
      amount: z.coerce.number().finite().min(1, 'Minimum recharge is ₹1').max(50000, 'Maximum recharge is ₹50,000'),
    }),
  },
  verifyWalletRecharge: {
    body: z.object({
      razorpay_order_id: z.string().trim().min(1).max(120),
      razorpay_payment_id: z.string().trim().min(1).max(120),
      razorpay_signature: z.string().trim().min(1).max(300),
    }),
  },
};
