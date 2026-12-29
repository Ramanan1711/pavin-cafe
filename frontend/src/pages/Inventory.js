import React, { useState, useEffect, useCallback, useRef } from 'react';
import toast from 'react-hot-toast';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import API from '../api';
import AdminShell, { canAccessSubPage, firstAllowedSubPage, getStoredAdminUser } from '../components/AdminShell';
import AppIcon from '../components/AppIcon';
import './Inventory.css';

const CATEGORIES = ['Meat', 'Grocery', 'Vegetables', 'Dairy', 'Spices', 'Beverages', 'Packaging', 'Other'];
const UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'pkt', 'box', 'bag'];
const MEAL_TYPES = ['Breakfast', 'Lunch', 'Snacks', 'Dinner', 'General'];
const USAGE_TYPES = [
  { id: 'prep', label: 'Food Preparing' },
  { id: 'waste', label: 'Waste / Spoilage' },
  { id: 'adjustment', label: 'Manual Adjustment' },
];

const todayIST = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year').value;
  const m = parts.find((p) => p.type === 'month').value;
  const d = parts.find((p) => p.type === 'day').value;
  return `${y}-${m}-${d}`;
};

const fmtDate = (val) => {
  if (!val) return '-';
  const raw = String(val);
  // Plain YYYY-MM-DD strings stay verbatim; ISO timestamps from pg DATE columns convert in IST.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T00:00:00+05:30`) : new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
};

const fmtQty = (val) => {
  const n = Number(val || 0);
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(3)));
};

const fmtCurrency = (val) =>
  `₹${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const catClass = (cat) => `inv-cat-${String(cat || 'other').toLowerCase()}`;

const stockStatus = (item) => {
  const qty = Number(item.current_qty || 0);
  const min = Number(item.min_stock_level || 0);
  if (qty <= 0) return { label: 'Out of Stock', cls: 'inv-status-out' };
  if (qty <= min) return { label: 'Low Stock', cls: 'inv-status-low' };
  return { label: 'In Stock', cls: 'inv-status-ok' };
};

export default function Inventory() {
  const currentAdmin = getStoredAdminUser();
  const canTab = (id) => canAccessSubPage(currentAdmin, '/inventory', id);
  const [tab, setTab] = useState(() => firstAllowedSubPage(currentAdmin, '/inventory', 'stock'));
  const [items, setItems] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [usageLogs, setUsageLogs] = useState([]);
  const [summary, setSummary] = useState(null);
  const [insights, setInsights] = useState(null);
  const [recipes, setRecipes] = useState([]);
  const [menuLinks, setMenuLinks] = useState([]);
  const [menuSearch, setMenuSearch] = useState('');
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Three-dot action menu
  const [openMenu, setOpenMenu] = useState(null); // { item, top, left, openUp }
  const menuRef = useRef(null);

  // Modals
  const [itemModal, setItemModal] = useState(null); // null | { mode: 'create' | 'edit', item? }
  const [itemForm, setItemForm] = useState({ name: '', category: 'Grocery', unit: 'kg', opening_qty: '', min_stock_level: '', avg_unit_cost: '' });
  const [purchaseModal, setPurchaseModal] = useState(false);
  const [purchaseForm, setPurchaseForm] = useState({ item_id: '', purchase_date: todayIST(), quantity: '', unit_cost: '', total_expense: '', supplier: '', bill_ref: '', notes: '' });
  const [usageModal, setUsageModal] = useState(false);
  const [usageForm, setUsageForm] = useState({ item_id: '', usage_date: todayIST(), meal_type: 'Lunch', usage_type: 'prep', dish_name: '', quantity_used: '', notes: '' });
  const [bulkModal, setBulkModal] = useState(false);
  const [bulkHeader, setBulkHeader] = useState({ purchase_date: todayIST(), supplier: '', bill_ref: '', notes: '' });
  const [bulkRows, setBulkRows] = useState([{ item_id: '', quantity: '', unit_cost: '', total_expense: '' }]);
  const [recipeModal, setRecipeModal] = useState(null); // null | { mode: 'create' | 'edit', recipe? }
  const [recipeForm, setRecipeForm] = useState({ name: '', meal_type: 'Lunch', default_servings: '100', notes: '', items: [{ item_id: '', quantity: '' }] });
  const [applyModal, setApplyModal] = useState(null); // recipe
  const [applyForm, setApplyForm] = useState({ usage_date: todayIST(), meal_type: 'Lunch', multiplier: '1', notes: '' });
  const [linkModal, setLinkModal] = useState(null); // menuItem
  const [linkRows, setLinkRows] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const sumParams = {};
      if (fromDate) sumParams.from = fromDate;
      if (toDate) sumParams.to = toDate;

      const pParams = {};
      if (catFilter !== 'all') pParams.category = catFilter;
      if (fromDate) pParams.from = fromDate;
      if (toDate) pParams.to = toDate;

      const uParams = {};
      if (fromDate) uParams.from = fromDate;
      if (toDate) uParams.to = toDate;

      const [iRes, pRes, uRes, sRes, rRes, mlRes, inRes] = await Promise.all([
        API.get('/inventory/items'),
        API.get('/inventory/purchases', { params: pParams }),
        API.get('/inventory/usage', { params: uParams }),
        API.get('/inventory/summary', { params: sumParams }),
        API.get('/inventory/recipes'),
        API.get('/inventory/menu-links'),
        API.get('/inventory/insights', { params: sumParams }),
      ]);
      setItems(iRes.data || []);
      setPurchases(pRes.data || []);
      setUsageLogs(uRes.data || []);
      setSummary(sRes.data || null);
      setRecipes(rRes.data || []);
      setMenuLinks(mlRes.data || []);
      setInsights(inRes.data || null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not load inventory data');
    } finally {
      setLoading(false);
    }
  }, [catFilter, fromDate, toDate]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!openMenu) return;
    const close = (e) => {
      if (menuRef.current && menuRef.current.contains(e.target)) return;
      if (e.target.closest && e.target.closest('.inv-kebab-btn')) return;
      setOpenMenu(null);
    };
    const onKey = (e) => { if (e.key === 'Escape') setOpenMenu(null); };
    const onScroll = () => setOpenMenu(null);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [openMenu]);

  const toggleMenu = (e, item) => {
    e.stopPropagation();
    if (openMenu?.item?.id === item.id) {
      setOpenMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 260;
    const approxHeight = 280;
    const openUp = window.innerHeight - rect.bottom < approxHeight && rect.top > approxHeight;
    const left = Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12));
    const top = openUp ? rect.top - 8 : rect.bottom + 8;
    setOpenMenu({ item, top, left, openUp });
  };

  // Filtered stock items
  const filteredItems = items.filter((item) => {
    if (catFilter !== 'all' && item.category !== catFilter) return false;
    if (search.trim() && !item.name.toLowerCase().includes(search.trim().toLowerCase())) return false;
    const qty = Number(item.current_qty || 0);
    const min = Number(item.min_stock_level || 0);
    if (statusFilter === 'out' && qty > 0) return false;
    if (statusFilter === 'low' && !(qty > 0 && qty <= min)) return false;
    if (statusFilter === 'ok' && qty <= min) return false;
    return true;
  });

  // ── Item handlers ──
  const openCreateItem = () => {
    setItemForm({ name: '', category: 'Grocery', unit: 'kg', opening_qty: '0', min_stock_level: '0', avg_unit_cost: '0' });
    setItemModal({ mode: 'create' });
  };

  const openEditItem = (item) => {
    setItemForm({
      name: item.name,
      category: item.category,
      unit: item.unit,
      opening_qty: String(item.current_qty),
      min_stock_level: String(item.min_stock_level),
      avg_unit_cost: String(item.avg_unit_cost),
    });
    setItemModal({ mode: 'edit', item });
  };

  const saveItem = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (itemModal.mode === 'edit') {
        await API.put(`/inventory/items/${itemModal.item.id}`, {
          name: itemForm.name,
          category: itemForm.category,
          unit: itemForm.unit,
          min_stock_level: Number(itemForm.min_stock_level || 0),
        });
        toast.success('Stock item updated');
      } else {
        await API.post('/inventory/items', {
          name: itemForm.name,
          category: itemForm.category,
          unit: itemForm.unit,
          opening_qty: Number(itemForm.opening_qty || 0),
          min_stock_level: Number(itemForm.min_stock_level || 0),
          avg_unit_cost: Number(itemForm.avg_unit_cost || 0),
        });
        toast.success('Stock item added');
      }
      setItemModal(null);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save stock item');
    } finally {
      setSubmitting(false);
    }
  };

  const removeItem = async (item) => {
    if (!window.confirm(`Remove "${item.name}" from active stock list?`)) return;
    try {
      await API.delete(`/inventory/items/${item.id}`);
      toast.success('Item removed');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not remove item');
    }
  };

  // ── Purchase handlers ──
  const openPurchaseFor = (item = null) => {
    setPurchaseForm({
      item_id: item ? String(item.id) : (items[0]?.id ? String(items[0].id) : ''),
      purchase_date: todayIST(),
      quantity: '',
      unit_cost: item && Number(item.avg_unit_cost) > 0 ? String(item.avg_unit_cost) : '',
      total_expense: '',
      supplier: '',
      bill_ref: '',
      notes: '',
    });
    setPurchaseModal(true);
  };

  const savePurchase = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await API.post('/inventory/purchases', {
        ...purchaseForm,
        item_id: Number(purchaseForm.item_id),
        quantity: Number(purchaseForm.quantity),
        unit_cost: purchaseForm.unit_cost !== '' ? Number(purchaseForm.unit_cost) : undefined,
        total_expense: purchaseForm.total_expense !== '' ? Number(purchaseForm.total_expense) : undefined,
      });
      toast.success('Purchase recorded & stock updated');
      setPurchaseModal(false);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not record purchase');
    } finally {
      setSubmitting(false);
    }
  };

  const removePurchase = async (p) => {
    if (!window.confirm(`Delete purchase of ${fmtQty(p.quantity)} ${p.item_unit} ${p.item_name}? This will deduct it back from remaining stock.`)) return;
    try {
      await API.delete(`/inventory/purchases/${p.id}`);
      toast.success('Purchase deleted');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete purchase');
    }
  };

  // ── Food Prep Usage handlers ──
  const openUsageFor = (item = null) => {
    setUsageForm({
      item_id: item ? String(item.id) : (items[0]?.id ? String(items[0].id) : ''),
      usage_date: todayIST(),
      meal_type: 'Lunch',
      usage_type: 'prep',
      dish_name: '',
      quantity_used: '',
      notes: '',
    });
    setUsageModal(true);
  };

  const saveUsage = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await API.post('/inventory/usage', {
        ...usageForm,
        item_id: Number(usageForm.item_id),
        quantity_used: Number(usageForm.quantity_used),
      });
      toast.success('Food prep usage logged & stock deducted');
      setUsageModal(false);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not log usage');
    } finally {
      setSubmitting(false);
    }
  };

  const removeUsage = async (u) => {
    if (!window.confirm(`Delete usage entry for "${u.dish_name}"? ${fmtQty(u.quantity_used)} ${u.item_unit} will be restored to stock.`)) return;
    try {
      await API.delete(`/inventory/usage/${u.id}`);
      toast.success('Usage entry reverted');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete usage entry');
    }
  };

  // ── Bulk Purchase handlers ──
  const openBulkPurchase = () => {
    setBulkHeader({ purchase_date: todayIST(), supplier: '', bill_ref: '', notes: '' });
    setBulkRows([{ item_id: items[0]?.id ? String(items[0].id) : '', quantity: '', unit_cost: '', total_expense: '' }]);
    setBulkModal(true);
  };

  const updateBulkRow = (idx, field, val) => {
    setBulkRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: val } : r)));
  };

  const addBulkRow = () => {
    setBulkRows((prev) => [...prev, { item_id: '', quantity: '', unit_cost: '', total_expense: '' }]);
  };

  const removeBulkRow = (idx) => {
    setBulkRows((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const bulkRowTotal = (r) => {
    if (r.total_expense !== '') return Number(r.total_expense || 0);
    return Number(r.quantity || 0) * Number(r.unit_cost || 0);
  };

  const bulkGrandTotal = bulkRows.reduce((sum, r) => sum + bulkRowTotal(r), 0);

  const saveBulkPurchase = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        ...bulkHeader,
        items: bulkRows.map((r) => ({
          item_id: Number(r.item_id),
          quantity: Number(r.quantity),
          unit_cost: r.unit_cost !== '' ? Number(r.unit_cost) : undefined,
          total_expense: r.total_expense !== '' ? Number(r.total_expense) : undefined,
        })),
      };
      const res = await API.post('/inventory/purchases/bulk', payload);
      toast.success(`Saved ${res.data.count} purchases (${fmtCurrency(res.data.total_expense)})`);
      setBulkModal(false);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save bulk purchase');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Recipe Template handlers ──
  const openCreateRecipe = () => {
    setRecipeForm({
      name: '',
      meal_type: 'Lunch',
      default_servings: '100',
      notes: '',
      items: [{ item_id: items[0]?.id ? String(items[0].id) : '', quantity: '' }],
    });
    setRecipeModal({ mode: 'create' });
  };

  const openEditRecipe = (recipe) => {
    setRecipeForm({
      name: recipe.name,
      meal_type: recipe.meal_type,
      default_servings: String(recipe.default_servings || 100),
      notes: recipe.notes || '',
      items: recipe.items.length
        ? recipe.items.map((ing) => ({ item_id: String(ing.item_id), quantity: String(ing.quantity) }))
        : [{ item_id: '', quantity: '' }],
    });
    setRecipeModal({ mode: 'edit', recipe });
  };

  const saveRecipe = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        name: recipeForm.name,
        meal_type: recipeForm.meal_type,
        default_servings: Number(recipeForm.default_servings || 100),
        notes: recipeForm.notes,
        items: recipeForm.items.map((r) => ({ item_id: Number(r.item_id), quantity: Number(r.quantity) })),
      };
      if (recipeModal.mode === 'edit') {
        await API.put(`/inventory/recipes/${recipeModal.recipe.id}`, payload);
        toast.success('Recipe template updated');
      } else {
        await API.post('/inventory/recipes', payload);
        toast.success('Recipe template saved');
      }
      setRecipeModal(null);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save recipe template');
    } finally {
      setSubmitting(false);
    }
  };

  const deleteRecipe = async (recipe) => {
    if (!window.confirm(`Delete recipe template "${recipe.name}"?`)) return;
    try {
      await API.delete(`/inventory/recipes/${recipe.id}`);
      toast.success('Recipe template deleted');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete recipe');
    }
  };

  const openApplyRecipe = (recipe) => {
    setApplyForm({ usage_date: todayIST(), meal_type: recipe.meal_type, multiplier: '1', notes: '' });
    setApplyModal(recipe);
  };

  const doApplyRecipe = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await API.post(`/inventory/recipes/${applyModal.id}/apply`, {
        ...applyForm,
        multiplier: Number(applyForm.multiplier || 1),
      });
      toast.success(`Deducted ${res.data.deducted_count} ingredient(s) for ${res.data.recipe_name}`);
      setApplyModal(null);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not apply recipe');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Menu Item Link handlers ──
  const openLinkModal = (menuItem) => {
    setLinkRows(
      menuItem.ingredients.length
        ? menuItem.ingredients.map((l) => ({ item_id: String(l.item_id), qty_per_unit: String(l.qty_per_unit) }))
        : [{ item_id: items[0]?.id ? String(items[0].id) : '', qty_per_unit: '' }]
    );
    setLinkModal(menuItem);
  };

  const saveLinks = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const cleaned = linkRows.filter((r) => r.item_id && r.qty_per_unit !== '');
      await API.put(`/inventory/menu-links/${linkModal.id}`, {
        ingredients: cleaned.map((r) => ({ item_id: Number(r.item_id), qty_per_unit: Number(r.qty_per_unit) })),
      });
      toast.success(`Saved auto-deduction links for ${linkModal.name}`);
      setLinkModal(null);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save menu links');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Exports ──
  const exportStockExcel = () => {
    const rows = filteredItems.map((i) => ({
      Item: i.name,
      Category: i.category,
      Unit: i.unit,
      'Quantity Remaining': Number(i.current_qty),
      'Min Stock Level': Number(i.min_stock_level),
      'Avg Cost / Unit': Number(i.avg_unit_cost),
      'Est. Stock Value': Number((Number(i.current_qty) * Number(i.avg_unit_cost)).toFixed(2)),
      Status: stockStatus(i).label,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Stock Remaining');
    XLSX.writeFile(wb, `Inventory_Stock_${todayIST()}.xlsx`);
  };

  const exportExpensePDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(17);
    doc.setTextColor(14, 59, 67);
    doc.text('Pavin Cafeteria — Weekly Purchase & Expense Report', 14, 18);
    doc.setFontSize(10);
    doc.setTextColor(84, 117, 124);
    doc.text(`Generated: ${fmtDate(todayIST())} | Total Entries: ${purchases.length}`, 14, 25);

    const totalExp = purchases.reduce((sum, p) => sum + Number(p.total_expense || 0), 0);
    autoTable(doc, {
      startY: 31,
      head: [['Date', 'Item', 'Category', 'Qty', 'Supplier', 'Expense (Rs)']],
      body: purchases.map((p) => [
        fmtDate(p.purchase_date),
        p.item_name,
        p.category,
        `${fmtQty(p.quantity)} ${p.item_unit}`,
        p.supplier || '-',
        Number(p.total_expense).toFixed(2),
      ]),
      foot: [['', '', '', '', 'Total Expense', totalExp.toFixed(2)]],
      headStyles: { fillColor: [21, 77, 85] },
      footStyles: { fillColor: [230, 243, 245], textColor: [14, 59, 67], fontStyle: 'bold' },
    });
    doc.save(`Inventory_Expenses_${todayIST()}.pdf`);
  };

  const exportInsightsPDF = () => {
    if (!insights) return;
    const pnl = insights.pnl || {};
    const waste = insights.waste || {};
    const doc = new jsPDF();
    doc.setFontSize(17);
    doc.setTextColor(14, 59, 67);
    doc.text('Pavin Cafeteria — Profit & Loss Insights Report', 14, 18);
    doc.setFontSize(10);
    doc.setTextColor(84, 117, 124);
    doc.text(
      `Range: ${fmtDate(insights.range?.from)} to ${fmtDate(insights.range?.to)} | Generated: ${fmtDate(todayIST())}`,
      14,
      25
    );

    autoTable(doc, {
      startY: 31,
      head: [['Metric', 'Value', 'Details']],
      body: [
        ['Total Revenue', `Rs ${Number(pnl.total_revenue || 0).toFixed(2)}`, `Orders: ${pnl.orders_count || 0} | Admin: ${pnl.admin_count || 0} | Meals: ${pnl.meal_count || 0}`],
        ['Total Inventory Expense', `Rs ${Number(pnl.total_expense || 0).toFixed(2)}`, `Meat: Rs ${Number(pnl.meat_expense || 0).toFixed(2)} | Grocery: Rs ${Number(pnl.grocery_expense || 0).toFixed(2)}`],
        ['Net Profit / (Loss)', `Rs ${Number(pnl.net_profit || 0).toFixed(2)}`, `Net Margin: ${Number(pnl.net_margin_pct || 0).toFixed(1)}%`],
        ['Food Cost %', `${Number(pnl.food_cost_pct || 0).toFixed(1)}%`, 'Target < 40%'],
        ['Waste Cost Lost', `Rs ${Number(waste.total_loss || 0).toFixed(2)}`, `${waste.entries || 0} entries (${Number(waste.pct_of_expense || 0).toFixed(1)}% of expense)`],
      ],
      headStyles: { fillColor: [21, 77, 85] },
    });

    if (insights.dish_costing && insights.dish_costing.length > 0) {
      autoTable(doc, {
        startY: doc.lastAutoTable.finalY + 8,
        head: [['Menu Item', 'Selling (Rs)', 'Plate Cost (Rs)', 'Profit (Rs)', 'Margin %', 'Food Cost %']],
        body: insights.dish_costing.map((d) => [
          d.name,
          Number(d.selling_price || 0).toFixed(2),
          Number(d.plate_cost || 0).toFixed(2),
          Number(d.profit_per_plate || 0).toFixed(2),
          `${Number(d.margin_pct || 0).toFixed(1)}%`,
          `${Number(d.food_cost_pct || 0).toFixed(1)}%`,
        ]),
        headStyles: { fillColor: [21, 77, 85] },
      });
    }

    doc.save(`Inventory_PnL_${todayIST()}.pdf`);
  };

  const selectedPurchaseItem = items.find((i) => String(i.id) === String(purchaseForm.item_id));
  const selectedUsageItem = items.find((i) => String(i.id) === String(usageForm.item_id));
  const computedTotal = purchaseForm.total_expense !== ''
    ? Number(purchaseForm.total_expense || 0)
    : Number(purchaseForm.quantity || 0) * Number(purchaseForm.unit_cost || 0);

  const stockStats = summary?.stock || { total_items: items.length, low_stock_count: 0, out_of_stock_count: 0, stock_value: 0 };
  const expStats = summary?.expenses || { total: 0, meat: 0, grocery: 0, by_category: [] };
  const rangeLabel = summary?.range ? `${fmtDate(summary.range.from)} → ${fmtDate(summary.range.to)}` : 'This Week';

  return (
    <AdminShell
      title="Inventory Management"
      headerRight={
        <button type="button" className="inv-btn inv-btn-secondary" onClick={loadAll}>
          <AppIcon name="refresh" size={14} />
          Refresh
        </button>
      }
    >
      <div className="inv-page">
        {/* ── KPI Summary Row ── */}
        <section className="inv-kpi-grid" aria-label="Inventory summary">
          <div className="inv-kpi-card is-accent">
            <span className="inv-kpi-label">
              <AppIcon name="receipt" size={13} />
              Total Expense
            </span>
            <span className="inv-kpi-value">{fmtCurrency(expStats.total)}</span>
            <span className="inv-kpi-sub">{rangeLabel}</span>
          </div>

          <div className="inv-kpi-card">
            <span className="inv-kpi-label">
              <AppIcon name="flame" size={13} color="#b91c1c" />
              Meat Expense
            </span>
            <span className="inv-kpi-value is-meat">{fmtCurrency(expStats.meat)}</span>
            <span className="inv-kpi-sub">
              {expStats.total > 0 ? `${((expStats.meat / expStats.total) * 100).toFixed(0)}% of expense` : '0% of expense'}
            </span>
          </div>

          <div className="inv-kpi-card">
            <span className="inv-kpi-label">
              <AppIcon name="box" size={13} color="#0369a1" />
              Grocery Expense
            </span>
            <span className="inv-kpi-value is-grocery">{fmtCurrency(expStats.grocery)}</span>
            <span className="inv-kpi-sub">
              {expStats.total > 0 ? `${((expStats.grocery / expStats.total) * 100).toFixed(0)}% of expense` : '0% of expense'}
            </span>
          </div>

          <div className="inv-kpi-card">
            <span className="inv-kpi-label">
              <AppIcon name="alert" size={13} color="#c2410c" />
              Low / Out of Stock
            </span>
            <span className="inv-kpi-value is-warn">
              {Number(stockStats.low_stock_count || 0) + Number(stockStats.out_of_stock_count || 0)}
            </span>
            <span className="inv-kpi-sub">
              {stockStats.total_items} tracked items · {stockStats.out_of_stock_count} out
            </span>
          </div>
        </section>

        {/* ── Tabs & Quick Actions ── */}
        <div className="inv-toolbar">
          <div className="inv-tabs" role="tablist">
            {canTab('stock') && (
              <button type="button" className={`inv-tab ${tab === 'stock' ? 'is-active' : ''}`} onClick={() => setTab('stock')}>
                <AppIcon name="layers" size={15} />
                Stock Remaining
              </button>
            )}
            {canTab('purchases') && (
              <button type="button" className={`inv-tab ${tab === 'purchases' ? 'is-active' : ''}`} onClick={() => setTab('purchases')}>
                <AppIcon name="receipt" size={15} />
                Weekly Purchases
              </button>
            )}
            {canTab('usage') && (
              <button type="button" className={`inv-tab ${tab === 'usage' ? 'is-active' : ''}`} onClick={() => setTab('usage')}>
                <AppIcon name="utensils" size={15} />
                Food Preparing
              </button>
            )}
            {canTab('recipes') && (
              <button type="button" className={`inv-tab ${tab === 'recipes' ? 'is-active' : ''}`} onClick={() => setTab('recipes')}>
                <AppIcon name="clipboard" size={15} />
                Recipes
              </button>
            )}
            {canTab('links') && (
              <button type="button" className={`inv-tab ${tab === 'links' ? 'is-active' : ''}`} onClick={() => setTab('links')}>
                <AppIcon name="refresh" size={15} />
                Menu Links
              </button>
            )}
            {canTab('summary') && (
              <button type="button" className={`inv-tab ${tab === 'summary' ? 'is-active' : ''}`} onClick={() => setTab('summary')}>
                <AppIcon name="bar-chart" size={15} />
                Expense Summary
              </button>
            )}
            {canTab('insights') && (
              <button type="button" className={`inv-tab ${tab === 'insights' ? 'is-active' : ''}`} onClick={() => setTab('insights')}>
                <AppIcon name="shield" size={15} />
                Profit &amp; Loss
              </button>
            )}
          </div>

          <div className="inv-quick-actions">
            <button type="button" className="inv-btn inv-btn-secondary" onClick={openCreateItem}>
              <AppIcon name="plus" size={14} />
              Add Item
            </button>
            <button type="button" className="inv-btn inv-btn-primary" disabled={items.length === 0} onClick={openBulkPurchase}>
              <AppIcon name="plus" size={14} />
              Bulk Purchase
            </button>
            <button type="button" className="inv-btn inv-btn-success" disabled={items.length === 0} onClick={() => openUsageFor(null)}>
              <AppIcon name="utensils" size={14} />
              Log Food Prep
            </button>
          </div>
        </div>

        {/* ── Filters ── */}
        {tab !== 'recipes' && tab !== 'links' && (
        <div className="inv-filters">
          {tab === 'stock' && (
            <>
              <input
                className="inv-input inv-search"
                placeholder="Search stock item..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select className="inv-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">All Stock Status</option>
                <option value="ok">In Stock</option>
                <option value="low">Low Stock</option>
                <option value="out">Out of Stock</option>
              </select>
            </>
          )}
          {tab !== 'insights' && (
            <select className="inv-select" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
              <option value="all">All Categories</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
          {tab !== 'stock' && (
            <>
              <input type="date" className="inv-input" value={fromDate} onChange={(e) => setFromDate(e.target.value)} title="From date" />
              <input type="date" className="inv-input" value={toDate} onChange={(e) => setToDate(e.target.value)} title="To date" />
              {(fromDate || toDate) && (
                <button type="button" className="inv-btn inv-btn-ghost" onClick={() => { setFromDate(''); setToDate(''); }}>
                  Clear Dates
                </button>
              )}
            </>
          )}
          {tab === 'insights' && (
            <button type="button" className="inv-btn inv-btn-secondary" disabled={!insights} onClick={exportInsightsPDF}>
              <AppIcon name="file-text" size={14} />
              Export P&amp;L PDF
            </button>
          )}
          {tab === 'stock' && (
            <button type="button" className="inv-btn inv-btn-secondary" onClick={exportStockExcel}>
              <AppIcon name="bar-chart" size={14} />
              Export Excel
            </button>
          )}
          {tab === 'purchases' && (
            <>
              <button type="button" className="inv-btn inv-btn-secondary" disabled={items.length === 0} onClick={() => openPurchaseFor(null)}>
                <AppIcon name="plus" size={14} />
                Single Entry
              </button>
              <button type="button" className="inv-btn inv-btn-secondary" onClick={exportExpensePDF}>
                <AppIcon name="file-text" size={14} />
                Export PDF
              </button>
            </>
          )}
        </div>
        )}

        {/* ── TAB 1: Stock Remaining ── */}
        {tab === 'stock' && (
          loading ? (
            <div className="inv-empty">Loading stock inventory…</div>
          ) : filteredItems.length === 0 ? (
            <div className="inv-empty">
              {items.length === 0
                ? 'No stock items yet. Click "+ Add Item" to start tracking Meat, Grocery, Vegetables & more.'
                : 'No stock items match your filters.'}
            </div>
          ) : (
            <div className="inv-table-wrap">
              <table className="inv-table">
                <thead>
                  <tr>
                    <th>Item Name</th>
                    <th>Category</th>
                    <th>Quantity Remaining</th>
                    <th>Min Stock</th>
                    <th>Avg Cost / Unit</th>
                    <th>Est. Value</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'center', width: 76 }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((item) => {
                    const st = stockStatus(item);
                    const estVal = Number(item.current_qty || 0) * Number(item.avg_unit_cost || 0);
                    return (
                      <tr key={item.id}>
                        <td><strong>{item.name}</strong></td>
                        <td><span className={`inv-pill ${catClass(item.category)}`}>{item.category}</span></td>
                        <td>
                          <span className="inv-qty-strong">{fmtQty(item.current_qty)}</span> {item.unit}
                        </td>
                        <td>{fmtQty(item.min_stock_level)} {item.unit}</td>
                        <td>{fmtCurrency(item.avg_unit_cost)}</td>
                        <td>{fmtCurrency(estVal)}</td>
                        <td><span className={`inv-pill ${st.cls}`}>{st.label}</span></td>
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            className={`inv-kebab-btn ${openMenu?.item?.id === item.id ? 'is-open' : ''}`}
                            aria-label={`Actions for ${item.name}`}
                            onClick={(e) => toggleMenu(e, item)}
                          >
                            ⋮
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {/* ── TAB 2: Weekly Purchases & Expenses ── */}
        {tab === 'purchases' && (
          loading ? (
            <div className="inv-empty">Loading purchases…</div>
          ) : purchases.length === 0 ? (
            <div className="inv-empty">No purchase entries found for this filter.</div>
          ) : (
            <div className="inv-table-wrap">
              <table className="inv-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Week Of</th>
                    <th>Item</th>
                    <th>Category</th>
                    <th>Qty Purchased</th>
                    <th>Unit Cost</th>
                    <th>Total Expense</th>
                    <th>Supplier / Bill</th>
                    <th style={{ textAlign: 'center', width: 64 }}>Del</th>
                  </tr>
                </thead>
                <tbody>
                  {purchases.map((p) => (
                    <tr key={p.id}>
                      <td>{fmtDate(p.purchase_date)}</td>
                      <td>{fmtDate(p.week_start)}</td>
                      <td><strong>{p.item_name}</strong></td>
                      <td><span className={`inv-pill ${catClass(p.category)}`}>{p.category}</span></td>
                      <td>{fmtQty(p.quantity)} {p.item_unit}</td>
                      <td>{fmtCurrency(p.unit_cost)}</td>
                      <td><strong>{fmtCurrency(p.total_expense)}</strong></td>
                      <td>{[p.supplier, p.bill_ref].filter(Boolean).join(' · ') || '-'}</td>
                      <td style={{ textAlign: 'center' }}>
                        <button type="button" className="inv-delete-icon-btn" title="Delete purchase" onClick={() => removePurchase(p)}>
                          <AppIcon name="trash" size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {/* ── TAB 3: Food Preparing / Usage ── */}
        {tab === 'usage' && (
          loading ? (
            <div className="inv-empty">Loading food prep logs…</div>
          ) : usageLogs.length === 0 ? (
            <div className="inv-empty">No food preparing logs yet. Click "Log Food Prep" to deduct stock used in kitchen.</div>
          ) : (
            <div className="inv-table-wrap">
              <table className="inv-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Meal</th>
                    <th>Dish / Purpose</th>
                    <th>Stock Item</th>
                    <th>Type</th>
                    <th>Qty Used</th>
                    <th>Logged By</th>
                    <th style={{ textAlign: 'center', width: 64 }}>Del</th>
                  </tr>
                </thead>
                <tbody>
                  {usageLogs.map((u) => (
                    <tr key={u.id}>
                      <td>{fmtDate(u.usage_date)}</td>
                      <td>{u.meal_type}</td>
                      <td><strong>{u.dish_name}</strong></td>
                      <td>{u.item_name}</td>
                      <td>
                        <span className={`inv-pill inv-usage-${u.usage_type}`}>
                          {u.usage_type === 'prep' ? 'Food Prep' : u.usage_type === 'waste' ? 'Waste' : 'Adjustment'}
                        </span>
                      </td>
                      <td><strong>{fmtQty(u.quantity_used)}</strong> {u.item_unit}</td>
                      <td>{u.created_by_name || '-'}</td>
                      <td style={{ textAlign: 'center' }}>
                        <button type="button" className="inv-delete-icon-btn" title="Revert usage" onClick={() => removeUsage(u)}>
                          <AppIcon name="trash" size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {/* ── TAB 4: Daily Recipe Templates ── */}
        {tab === 'recipes' && (
          <div>
            <div className="inv-info-banner" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <span>
                <AppIcon name="info" size={15} style={{ marginRight: 6 }} />
                Save reusable daily recipes once (e.g. Chicken Biryani for 100 plates). One click deducts all ingredients together.
              </span>
              <button type="button" className="inv-btn inv-btn-primary" disabled={items.length === 0} onClick={openCreateRecipe}>
                <AppIcon name="plus" size={14} />
                New Recipe Template
              </button>
            </div>
            {recipes.length === 0 ? (
              <div className="inv-empty">No recipe templates yet. Create your first template to enable one-click kitchen deduction.</div>
            ) : (
              <div className="inv-recipe-grid">
                {recipes.map((r) => (
                  <div key={r.id} className="inv-recipe-card">
                    <div className="inv-recipe-head">
                      <div>
                        <h3 className="inv-recipe-title">{r.name}</h3>
                        <p className="inv-recipe-sub">{r.meal_type} · {r.default_servings} servings · {r.items.length} ingredients</p>
                      </div>
                      <button type="button" className="inv-delete-icon-btn" title="Delete recipe" onClick={() => deleteRecipe(r)}>
                        <AppIcon name="trash" size={14} />
                      </button>
                    </div>
                    <div className="inv-chip-list">
                      {r.items.map((ing) => {
                        const short = Number(ing.quantity) > Number(ing.current_qty);
                        return (
                          <span key={ing.id} className={`inv-ing-chip ${short ? 'is-short' : ''}`}>
                            {ing.item_name}: <strong>{fmtQty(ing.quantity)} {ing.item_unit}</strong>
                          </span>
                        );
                      })}
                    </div>
                    <div className="inv-recipe-actions">
                      <button type="button" className="inv-btn inv-btn-success" onClick={() => openApplyRecipe(r)}>
                        <AppIcon name="play" size={14} />
                        Apply Recipe
                      </button>
                      <button type="button" className="inv-btn inv-btn-secondary" onClick={() => openEditRecipe(r)}>
                        <AppIcon name="edit" size={14} />
                        Edit
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── TAB 5: Menu Item Links (Auto-Deduction) ── */}
        {tab === 'links' && (
          <div>
            <div className="inv-info-banner">
              <AppIcon name="refresh" size={15} />
              Map ingredients to your menu items. Whenever an order is completed/delivered, stock deducts automatically and logs under Food Preparing.
            </div>
            <div className="inv-filters">
              <input
                className="inv-input inv-search"
                placeholder="Search menu item..."
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
              />
            </div>
            <div className="inv-table-wrap">
              <table className="inv-table">
                <thead>
                  <tr>
                    <th>Menu Item</th>
                    <th>Category</th>
                    <th>Price</th>
                    <th>Linked Ingredients (per 1 unit sold)</th>
                    <th style={{ textAlign: 'right', width: 170 }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {menuLinks
                    .filter((m) => !menuSearch.trim() || m.name.toLowerCase().includes(menuSearch.trim().toLowerCase()) || (m.category || '').toLowerCase().includes(menuSearch.trim().toLowerCase()))
                    .map((m) => (
                      <tr key={m.id}>
                        <td><strong>{m.name}</strong></td>
                        <td>{m.category}</td>
                        <td>₹{Number(m.price).toFixed(0)}</td>
                        <td>
                          {m.ingredients.length === 0 ? (
                            <span style={{ color: '#6b8f96', fontSize: 12.5 }}>Not linked</span>
                          ) : (
                            <div className="inv-chip-list">
                              {m.ingredients.map((l) => (
                                <span key={l.id} className="inv-ing-chip">
                                  {l.item_name}: <strong>{fmtQty(l.qty_per_unit)} {l.item_unit}</strong>
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button type="button" className="inv-btn inv-btn-secondary" onClick={() => openLinkModal(m)}>
                            <AppIcon name="edit" size={13} />
                            {m.ingredients.length ? 'Edit Links' : 'Link Stock'}
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── TAB 6: Expense Summary (Meat / Grocery / Weekly) ── */}
        {tab === 'summary' && (
          <>
            <div className="inv-summary-grid">
              <div className="inv-panel">
                <h2 className="inv-panel-title">
                  <AppIcon name="bar-chart" size={17} />
                  Category Expense Breakdown
                </h2>
                {(!expStats.by_category || expStats.by_category.length === 0) ? (
                  <p style={{ color: '#54757c', fontSize: 13.5 }}>No expenses recorded in this date range.</p>
                ) : (
                  expStats.by_category.map((row) => {
                    const val = Number(row.total_expense || 0);
                    const pct = expStats.total > 0 ? Math.min(100, (val / expStats.total) * 100) : 0;
                    const barCls = row.category === 'Meat' ? 'is-meat' : row.category === 'Grocery' ? 'is-grocery' : '';
                    return (
                      <div key={row.category} className="inv-bar-row">
                        <div className="inv-bar-head">
                          <span>{row.category} ({row.purchase_count})</span>
                          <span>{fmtCurrency(val)} · {pct.toFixed(0)}%</span>
                        </div>
                        <div className="inv-bar-track">
                          <div className={`inv-bar-fill ${barCls}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="inv-panel">
                <h2 className="inv-panel-title">
                  <AppIcon name="calendar" size={17} />
                  Stock Value Snapshot
                </h2>
                <div className="inv-bar-row">
                  <div className="inv-bar-head"><span>Estimated Stock Value</span><span>{fmtCurrency(stockStats.stock_value)}</span></div>
                </div>
                <div className="inv-bar-row">
                  <div className="inv-bar-head"><span>Total Active Items</span><span>{stockStats.total_items}</span></div>
                </div>
                <div className="inv-bar-row">
                  <div className="inv-bar-head"><span>Low Stock Alerts</span><span style={{ color: '#b45309' }}>{stockStats.low_stock_count}</span></div>
                </div>
                <div className="inv-bar-row">
                  <div className="inv-bar-head"><span>Out of Stock Alerts</span><span style={{ color: '#b91c1c' }}>{stockStats.out_of_stock_count}</span></div>
                </div>
                <div className="inv-bar-row">
                  <div className="inv-bar-head"><span>Food Prep Entries (Range)</span><span>{summary?.usage_entries || 0}</span></div>
                </div>
              </div>
            </div>

            <div className="inv-table-wrap">
              <table className="inv-table">
                <thead>
                  <tr>
                    <th>Week Starting</th>
                    <th>Meat Expense</th>
                    <th>Grocery Expense</th>
                    <th>Other Expense</th>
                    <th>Total Weekly Expense</th>
                    <th>Entries</th>
                  </tr>
                </thead>
                <tbody>
                  {(!summary?.weekly || summary.weekly.length === 0) ? (
                    <tr><td colSpan={6} style={{ textAlign: 'center', color: '#54757c', padding: 28 }}>No weekly purchase history yet.</td></tr>
                  ) : (
                    summary.weekly.map((w) => (
                      <tr key={w.week_start}>
                        <td><strong>{fmtDate(w.week_start)}</strong></td>
                        <td style={{ color: '#b91c1c', fontWeight: 700 }}>{fmtCurrency(w.meat_expense)}</td>
                        <td style={{ color: '#0369a1', fontWeight: 700 }}>{fmtCurrency(w.grocery_expense)}</td>
                        <td>{fmtCurrency(w.other_expense)}</td>
                        <td><strong>{fmtCurrency(w.total_expense)}</strong></td>
                        <td>{w.entries}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* ── TAB 7: Profit & Loss Insights ── */}
        {tab === 'insights' && (() => {
          const pnl = insights?.pnl || {};
          const waste = insights?.waste || { total_loss: 0, entries: 0, pct_of_expense: 0, by_item: [], by_day: [] };
          const dishCosting = insights?.dish_costing || [];
          const weeklyPnl = insights?.weekly_pnl || [];
          const totalRev = Number(pnl.total_revenue || 0);
          const totalExp = Number(pnl.total_expense || 0);
          const netProfit = Number(pnl.net_profit || 0);
          const foodCostPct = Number(pnl.food_cost_pct || 0);
          const netMarginPct = Number(pnl.net_margin_pct || 0);
          const fcClass = foodCostPct <= 40 ? 'inv-margin-good' : foodCostPct <= 60 ? 'inv-margin-warn' : 'inv-margin-bad';
          const profitClass = netProfit >= 0 ? 'inv-margin-good' : 'inv-margin-bad';
          const revRows = [
            { label: `Customer Orders (${pnl.orders_count || 0})`, val: Number(pnl.orders_revenue || 0), cls: '' },
            { label: `Admin Bulk Orders (${pnl.admin_count || 0})`, val: Number(pnl.admin_revenue || 0), cls: 'is-grocery' },
            {
              label: `Meal Plans Collected (${pnl.meal_count || 0})`,
              val: Number(pnl.meal_revenue || 0),
              sub: `Customer ${fmtCurrency(pnl.meal_customer_revenue)} + Subsidy ${fmtCurrency(pnl.meal_subsidy_revenue)}`,
              cls: 'is-meal',
            },
          ];

          return (
            <div className="inv-pnl-stack">
              {/* P&L KPI Cards */}
              <div className="inv-pnl-kpi-grid">
                <div className="inv-kpi-card is-accent">
                  <span className="inv-kpi-label">
                    <AppIcon name="bar-chart" size={13} />
                    Total Revenue
                  </span>
                  <span className="inv-kpi-value">{fmtCurrency(totalRev)}</span>
                  <span className="inv-kpi-sub">
                    {insights?.range ? `${fmtDate(insights.range.from)} → ${fmtDate(insights.range.to)}` : rangeLabel}
                  </span>
                </div>

                <div className="inv-kpi-card">
                  <span className="inv-kpi-label">
                    <AppIcon name="receipt" size={13} />
                    Total Expense
                  </span>
                  <span className="inv-kpi-value">{fmtCurrency(totalExp)}</span>
                  <span className="inv-kpi-sub">
                    Meat {fmtCurrency(pnl.meat_expense)} · Grocery {fmtCurrency(pnl.grocery_expense)}
                  </span>
                </div>

                <div className="inv-kpi-card">
                  <span className="inv-kpi-label">
                    <AppIcon name="shield" size={13} />
                    Net Profit / (Loss)
                  </span>
                  <span className={`inv-kpi-value ${profitClass}`}>{fmtCurrency(netProfit)}</span>
                  <span className="inv-kpi-sub">Net margin: {netMarginPct.toFixed(1)}%</span>
                </div>

                <div className="inv-kpi-card">
                  <span className="inv-kpi-label">
                    <AppIcon name="clock" size={13} />
                    Food Cost %
                  </span>
                  <span className={`inv-kpi-value ${fcClass}`}>{foodCostPct.toFixed(1)}%</span>
                  <span className="inv-kpi-sub">Target &lt; 40% (Expense ÷ Revenue)</span>
                </div>

                <div className="inv-kpi-card">
                  <span className="inv-kpi-label">
                    <AppIcon name="alert" size={13} color="#b91c1c" />
                    Waste Cost Lost
                  </span>
                  <span className="inv-kpi-value is-meat">{fmtCurrency(waste.total_loss)}</span>
                  <span className="inv-kpi-sub">
                    {waste.entries} entries · {Number(waste.pct_of_expense || 0).toFixed(1)}% of expense
                  </span>
                </div>
              </div>

              {/* Revenue Breakdown + Waste Overview */}
              <div className="inv-summary-grid">
                <div className="inv-panel">
                  <h2 className="inv-panel-title">
                    <AppIcon name="bar-chart" size={17} />
                    Revenue Breakdown
                  </h2>
                  {totalRev <= 0 ? (
                    <p className="inv-pnl-muted">No revenue recorded in this date range.</p>
                  ) : (
                    revRows.map((row) => {
                      const pct = totalRev > 0 ? Math.min(100, (row.val / totalRev) * 100) : 0;
                      return (
                        <div key={row.label} className="inv-bar-row">
                          <div className="inv-bar-head">
                            <span>{row.label}</span>
                            <span>{fmtCurrency(row.val)} · {pct.toFixed(1)}%</span>
                          </div>
                          {row.sub && <div className="inv-pnl-subnote">{row.sub}</div>}
                          <div className="inv-bar-track">
                            <div className={`inv-bar-fill ${row.cls}`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="inv-panel">
                  <h2 className="inv-panel-title">
                    <AppIcon name="calendar" size={17} />
                    Cost &amp; Margin Snapshot
                  </h2>
                  <div className="inv-bar-row">
                    <div className="inv-bar-head">
                      <span>Revenue vs Expense Ratio</span>
                      <span className={fcClass}>{foodCostPct.toFixed(1)}% food cost</span>
                    </div>
                    <div className="inv-bar-track">
                      <div
                        className={`inv-bar-fill ${foodCostPct <= 40 ? 'is-ok' : foodCostPct <= 60 ? 'is-warn' : 'is-meat'}`}
                        style={{ width: `${Math.min(100, foodCostPct)}%` }}
                      />
                    </div>
                  </div>
                  <div className="inv-bar-row">
                    <div className="inv-bar-head"><span>Linked Dishes Costed</span><span>{dishCosting.length}</span></div>
                  </div>
                  <div className="inv-bar-row">
                    <div className="inv-bar-head">
                      <span>Avg Dish Margin</span>
                      <span>
                        {dishCosting.length > 0
                          ? `${(dishCosting.reduce((s, d) => s + Number(d.margin_pct || 0), 0) / dishCosting.length).toFixed(1)}%`
                          : '—'}
                      </span>
                    </div>
                  </div>
                  <div className="inv-bar-row">
                    <div className="inv-bar-head">
                      <span>Waste as % of Revenue</span>
                      <span style={{ color: '#b91c1c' }}>
                        {totalRev > 0 ? `${((Number(waste.total_loss || 0) / totalRev) * 100).toFixed(1)}%` : '0.0%'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Weekly P&L Trend (Last 12 Weeks) */}
              <div className="inv-table-wrap">
                <div className="inv-pnl-table-head">
                  <h2 className="inv-panel-title" style={{ margin: 0 }}>
                    <AppIcon name="calendar" size={17} />
                    Weekly P&amp;L Trend (Last 12 Weeks)
                  </h2>
                </div>
                <table className="inv-table">
                  <thead>
                    <tr>
                      <th>Week Starting</th>
                      <th>Orders</th>
                      <th>Admin Orders</th>
                      <th>Meal Plans</th>
                      <th>Total Revenue</th>
                      <th>Expense</th>
                      <th>Net Profit</th>
                      <th>Food Cost %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {weeklyPnl.length === 0 ? (
                      <tr><td colSpan={8} className="inv-pnl-empty-cell">No weekly P&amp;L data yet.</td></tr>
                    ) : (
                      weeklyPnl.map((w) => {
                        const wpClass = Number(w.net_profit) >= 0 ? 'inv-margin-good' : 'inv-margin-bad';
                        const wfcClass = Number(w.food_cost_pct) <= 40 ? 'inv-margin-good' : Number(w.food_cost_pct) <= 60 ? 'inv-margin-warn' : 'inv-margin-bad';
                        return (
                          <tr key={w.week_start}>
                            <td><strong>{fmtDate(w.week_start)}</strong></td>
                            <td>{fmtCurrency(w.orders_rev)}</td>
                            <td>{fmtCurrency(w.admin_rev)}</td>
                            <td>{fmtCurrency(w.meal_rev)}</td>
                            <td><strong>{fmtCurrency(w.total_revenue)}</strong></td>
                            <td>{fmtCurrency(w.expense)}</td>
                            <td className={wpClass}><strong>{fmtCurrency(w.net_profit)}</strong></td>
                            <td className={wfcClass}><strong>{Number(w.food_cost_pct).toFixed(1)}%</strong></td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Dish-Level Costing */}
              <div className="inv-table-wrap">
                <div className="inv-pnl-table-head">
                  <h2 className="inv-panel-title" style={{ margin: 0 }}>
                    <AppIcon name="utensils" size={17} />
                    Dish-Level Costing (Plate Cost vs. Selling Price)
                  </h2>
                  <button type="button" className="inv-btn inv-btn-secondary" onClick={() => setTab('links')}>
                    <AppIcon name="refresh" size={13} />
                    Manage Menu Links
                  </button>
                </div>
                <table className="inv-table">
                  <thead>
                    <tr>
                      <th>Menu Item</th>
                      <th>Category</th>
                      <th>Selling Price</th>
                      <th>Plate Cost</th>
                      <th>Profit / Plate</th>
                      <th>Margin %</th>
                      <th>Food Cost %</th>
                      <th>Ingredients</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dishCosting.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="inv-pnl-empty-cell">
                          No dishes linked yet. Link ingredients in the <strong>Menu Links</strong> tab to calculate plate costs automatically.
                        </td>
                      </tr>
                    ) : (
                      dishCosting.map((d) => {
                        const mCls = Number(d.margin_pct) >= 50 ? 'inv-margin-good' : Number(d.margin_pct) >= 30 ? 'inv-margin-warn' : 'inv-margin-bad';
                        const fCls = Number(d.food_cost_pct) <= 40 ? 'inv-margin-good' : Number(d.food_cost_pct) <= 60 ? 'inv-margin-warn' : 'inv-margin-bad';
                        return (
                          <tr key={d.menu_item_id}>
                            <td><strong>{d.name}</strong></td>
                            <td>{d.category}</td>
                            <td>{fmtCurrency(d.selling_price)}</td>
                            <td>{fmtCurrency(d.plate_cost)}</td>
                            <td className={mCls}><strong>{fmtCurrency(d.profit_per_plate)}</strong></td>
                            <td className={mCls}><strong>{Number(d.margin_pct).toFixed(1)}%</strong></td>
                            <td className={fCls}>{Number(d.food_cost_pct).toFixed(1)}%</td>
                            <td>{d.ingredient_count}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Waste Cost Tracking */}
              <div className="inv-summary-grid">
                <div className="inv-table-wrap">
                  <div className="inv-pnl-table-head">
                    <h2 className="inv-panel-title" style={{ margin: 0 }}>
                      <AppIcon name="alert" size={17} color="#b91c1c" />
                      Top Wasted Ingredients (₹ Lost)
                    </h2>
                  </div>
                  <table className="inv-table">
                    <thead>
                      <tr>
                        <th>Ingredient</th>
                        <th>Qty Wasted</th>
                        <th>Entries</th>
                        <th>Cost Lost</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(!waste.by_item || waste.by_item.length === 0) ? (
                        <tr><td colSpan={4} className="inv-pnl-empty-cell">No waste logged in this date range.</td></tr>
                      ) : (
                        waste.by_item.map((item) => (
                          <tr key={item.item_id}>
                            <td>
                              <strong>{item.item_name}</strong>
                              <div className="inv-pnl-subnote">{item.category}</div>
                            </td>
                            <td>{fmtQty(item.qty_wasted)} {item.unit}</td>
                            <td>{item.entries}</td>
                            <td className="inv-margin-bad"><strong>{fmtCurrency(item.cost_lost)}</strong></td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="inv-table-wrap">
                  <div className="inv-pnl-table-head">
                    <h2 className="inv-panel-title" style={{ margin: 0 }}>
                      <AppIcon name="calendar" size={17} color="#b91c1c" />
                      Day-by-Day Waste Loss
                    </h2>
                  </div>
                  <table className="inv-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Entries</th>
                        <th>Cost Lost</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(!waste.by_day || waste.by_day.length === 0) ? (
                        <tr><td colSpan={3} className="inv-pnl-empty-cell">No waste logged in this date range.</td></tr>
                      ) : (
                        waste.by_day.map((day) => (
                          <tr key={day.usage_date}>
                            <td><strong>{fmtDate(day.usage_date)}</strong></td>
                            <td>{day.entries}</td>
                            <td className="inv-margin-bad"><strong>{fmtCurrency(day.cost_lost)}</strong></td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* ── Three-dot Action Menu ── */}
      {openMenu && (() => {
        const it = openMenu.item;
        const st = stockStatus(it);
        return (
          <div
            ref={menuRef}
            role="menu"
            className={`inv-kebab-menu ${openMenu.openUp ? 'is-up' : ''}`}
            style={{ top: openMenu.top, left: openMenu.left }}
          >
            <div className="inv-kebab-header">
              <p className="inv-kebab-title">{it.name}</p>
              <div className="inv-kebab-meta">
                {it.category} · <strong>{fmtQty(it.current_qty)} {it.unit}</strong> left ({st.label})<br />
                Min: {fmtQty(it.min_stock_level)} {it.unit} · Avg: {fmtCurrency(it.avg_unit_cost)}
              </div>
            </div>
            <button type="button" className="inv-kebab-item" onClick={() => { setOpenMenu(null); openPurchaseFor(it); }}>
              <AppIcon name="plus" size={15} />
              <span>Add Weekly Purchase</span>
            </button>
            <button type="button" className="inv-kebab-item" onClick={() => { setOpenMenu(null); openUsageFor(it); }}>
              <AppIcon name="utensils" size={15} />
              <span>Log Food Preparing</span>
            </button>
            <button type="button" className="inv-kebab-item" onClick={() => { setOpenMenu(null); openEditItem(it); }}>
              <AppIcon name="edit" size={15} />
              <span>Edit Item Details</span>
            </button>
            <button type="button" className="inv-kebab-item is-danger" onClick={() => { setOpenMenu(null); removeItem(it); }}>
              <AppIcon name="trash" size={15} />
              <span>Remove Item</span>
            </button>
          </div>
        );
      })()}

      {/* ── Add / Edit Stock Item Modal ── */}
      {itemModal && (
        <div className="inv-modal" onClick={(e) => { if (e.target === e.currentTarget && !submitting) setItemModal(null); }}>
          <form className="inv-modal-card" onSubmit={saveItem}>
            <div className="inv-modal-header">
              <h2 className="inv-modal-title">{itemModal.mode === 'edit' ? 'Edit Stock Item' : 'Add Stock Item'}</h2>
              <button type="button" className="inv-close-btn" onClick={() => setItemModal(null)}>
                <AppIcon name="close" size={15} />
              </button>
            </div>

            <label className="inv-field-label">Item Name *</label>
            <input className="inv-input" required placeholder="e.g. Chicken, Ponni Rice, Cooking Oil" value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} />

            <div className="inv-field-row">
              <div>
                <label className="inv-field-label">Category *</label>
                <select className="inv-select" value={itemForm.category} onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="inv-field-label">Unit *</label>
                <select className="inv-select" value={itemForm.unit} onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })}>
                  {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            </div>

            <div className="inv-field-row">
              <div>
                <label className="inv-field-label">Minimum Stock Alert</label>
                <input className="inv-input" type="number" min="0" step="0.001" value={itemForm.min_stock_level} onChange={(e) => setItemForm({ ...itemForm, min_stock_level: e.target.value })} />
              </div>
              {itemModal.mode === 'create' && (
                <div>
                  <label className="inv-field-label">Opening Qty</label>
                  <input className="inv-input" type="number" min="0" step="0.001" value={itemForm.opening_qty} onChange={(e) => setItemForm({ ...itemForm, opening_qty: e.target.value })} />
                </div>
              )}
            </div>

            {itemModal.mode === 'create' && (
              <>
                <label className="inv-field-label">Initial Avg Cost / Unit (₹)</label>
                <input className="inv-input" type="number" min="0" step="0.01" value={itemForm.avg_unit_cost} onChange={(e) => setItemForm({ ...itemForm, avg_unit_cost: e.target.value })} />
              </>
            )}

            <div className="inv-modal-actions">
              <button type="button" className="inv-btn inv-btn-secondary" onClick={() => setItemModal(null)}>Cancel</button>
              <button type="submit" className="inv-btn inv-btn-primary" disabled={submitting}>
                {submitting ? 'Saving…' : (itemModal.mode === 'edit' ? 'Save Changes' : 'Add Item')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Bulk Multi-Item Purchase Modal ── */}
      {bulkModal && (
        <div className="inv-modal" onClick={(e) => { if (e.target === e.currentTarget && !submitting) setBulkModal(false); }}>
          <form className="inv-modal-card is-wide" onSubmit={saveBulkPurchase}>
            <div className="inv-modal-header">
              <h2 className="inv-modal-title">Bulk Weekly Purchase (Multi-Item)</h2>
              <button type="button" className="inv-close-btn" onClick={() => setBulkModal(false)}>
                <AppIcon name="close" size={15} />
              </button>
            </div>

            <div className="inv-field-row">
              <div>
                <label className="inv-field-label">Purchase Date *</label>
                <input className="inv-input" type="date" required value={bulkHeader.purchase_date} onChange={(e) => setBulkHeader({ ...bulkHeader, purchase_date: e.target.value })} />
              </div>
              <div>
                <label className="inv-field-label">Supplier / Vendor</label>
                <input className="inv-input" placeholder="e.g. Fresh Foods Traders" value={bulkHeader.supplier} onChange={(e) => setBulkHeader({ ...bulkHeader, supplier: e.target.value })} />
              </div>
            </div>
            <div className="inv-field-row">
              <div>
                <label className="inv-field-label">Bill / Invoice No</label>
                <input className="inv-input" placeholder="e.g. INV-442" value={bulkHeader.bill_ref} onChange={(e) => setBulkHeader({ ...bulkHeader, bill_ref: e.target.value })} />
              </div>
              <div>
                <label className="inv-field-label">Notes</label>
                <input className="inv-input" placeholder="Optional" value={bulkHeader.notes} onChange={(e) => setBulkHeader({ ...bulkHeader, notes: e.target.value })} />
              </div>
            </div>

            <label className="inv-field-label" style={{ marginTop: 16 }}>Items in This Bill *</label>
            <div className="inv-row-list">
              {bulkRows.map((row, idx) => (
                <div key={idx} className="inv-dyn-row">
                  <select className="inv-select" required value={row.item_id} onChange={(e) => updateBulkRow(idx, 'item_id', e.target.value)}>
                    <option value="">Select stock item</option>
                    {items.map((i) => (
                      <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
                    ))}
                  </select>
                  <input className="inv-input" type="number" min="0.001" step="0.001" required placeholder="Qty" value={row.quantity} onChange={(e) => updateBulkRow(idx, 'quantity', e.target.value)} />
                  <input className="inv-input" type="number" min="0" step="0.01" placeholder="₹ / Unit" value={row.unit_cost} onChange={(e) => updateBulkRow(idx, 'unit_cost', e.target.value)} />
                  <input className="inv-input" type="number" min="0" step="0.01" placeholder="Total ₹" value={row.total_expense} onChange={(e) => updateBulkRow(idx, 'total_expense', e.target.value)} />
                  <button type="button" className="inv-delete-icon-btn" title="Remove row" onClick={() => removeBulkRow(idx)}>
                    <AppIcon name="trash" size={14} />
                  </button>
                </div>
              ))}
            </div>
            <button type="button" className="inv-btn inv-btn-secondary" style={{ marginTop: 10 }} onClick={addBulkRow}>
              <AppIcon name="plus" size={14} />
              Add Another Item Row
            </button>

            <div className="inv-calc-hint" style={{ marginTop: 14 }}>
              <span>Grand Total Expense ({bulkRows.length} items)</span>
              <span>{fmtCurrency(bulkGrandTotal)}</span>
            </div>

            <div className="inv-modal-actions">
              <button type="button" className="inv-btn inv-btn-secondary" onClick={() => setBulkModal(false)}>Cancel</button>
              <button type="submit" className="inv-btn inv-btn-primary" disabled={submitting}>
                {submitting ? 'Saving All…' : `Save All (${bulkRows.length} Items)`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Create / Edit Recipe Template Modal ── */}
      {recipeModal && (
        <div className="inv-modal" onClick={(e) => { if (e.target === e.currentTarget && !submitting) setRecipeModal(null); }}>
          <form className="inv-modal-card is-wide" onSubmit={saveRecipe}>
            <div className="inv-modal-header">
              <h2 className="inv-modal-title">{recipeModal.mode === 'edit' ? 'Edit Recipe Template' : 'New Recipe Template'}</h2>
              <button type="button" className="inv-close-btn" onClick={() => setRecipeModal(null)}>
                <AppIcon name="close" size={15} />
              </button>
            </div>

            <label className="inv-field-label">Template Name *</label>
            <input className="inv-input" required placeholder="e.g. Chicken Biryani (100 plates)" value={recipeForm.name} onChange={(e) => setRecipeForm({ ...recipeForm, name: e.target.value })} />

            <div className="inv-field-row">
              <div>
                <label className="inv-field-label">Default Meal Type</label>
                <select className="inv-select" value={recipeForm.meal_type} onChange={(e) => setRecipeForm({ ...recipeForm, meal_type: e.target.value })}>
                  {MEAL_TYPES.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="inv-field-label">Default Servings / Plates</label>
                <input className="inv-input" type="number" min="1" value={recipeForm.default_servings} onChange={(e) => setRecipeForm({ ...recipeForm, default_servings: e.target.value })} />
              </div>
            </div>

            <label className="inv-field-label" style={{ marginTop: 14 }}>Ingredients *</label>
            <div className="inv-row-list">
              {recipeForm.items.map((ing, idx) => (
                <div key={idx} className="inv-dyn-row is-two-col">
                  <select
                    className="inv-select"
                    required
                    value={ing.item_id}
                    onChange={(e) => setRecipeForm({
                      ...recipeForm,
                      items: recipeForm.items.map((x, i) => (i === idx ? { ...x, item_id: e.target.value } : x)),
                    })}
                  >
                    <option value="">Select stock item</option>
                    {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                  </select>
                  <input
                    className="inv-input"
                    type="number"
                    min="0.001"
                    step="0.001"
                    required
                    placeholder="Qty needed"
                    value={ing.quantity}
                    onChange={(e) => setRecipeForm({
                      ...recipeForm,
                      items: recipeForm.items.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)),
                    })}
                  />
                  <button
                    type="button"
                    className="inv-delete-icon-btn"
                    onClick={() => setRecipeForm({
                      ...recipeForm,
                      items: recipeForm.items.length === 1 ? recipeForm.items : recipeForm.items.filter((_, i) => i !== idx),
                    })}
                  >
                    <AppIcon name="trash" size={14} />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="inv-btn inv-btn-secondary"
              style={{ marginTop: 10 }}
              onClick={() => setRecipeForm({ ...recipeForm, items: [...recipeForm.items, { item_id: '', quantity: '' }] })}
            >
              <AppIcon name="plus" size={14} />
              Add Ingredient
            </button>

            <div className="inv-modal-actions">
              <button type="button" className="inv-btn inv-btn-secondary" onClick={() => setRecipeModal(null)}>Cancel</button>
              <button type="submit" className="inv-btn inv-btn-primary" disabled={submitting}>
                {submitting ? 'Saving…' : 'Save Template'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Apply Recipe Template Modal ── */}
      {applyModal && (() => {
        const mult = Math.max(0.01, Number(applyForm.multiplier || 1));
        const hasShortage = applyModal.items.some((ing) => Number((Number(ing.quantity) * mult).toFixed(3)) > Number(ing.current_qty));
        return (
          <div className="inv-modal" onClick={(e) => { if (e.target === e.currentTarget && !submitting) setApplyModal(null); }}>
            <form className="inv-modal-card" onSubmit={doApplyRecipe}>
              <div className="inv-modal-header">
                <h2 className="inv-modal-title">Apply: {applyModal.name}</h2>
                <button type="button" className="inv-close-btn" onClick={() => setApplyModal(null)}>
                  <AppIcon name="close" size={15} />
                </button>
              </div>

              <div className="inv-field-row">
                <div>
                  <label className="inv-field-label">Date *</label>
                  <input className="inv-input" type="date" required value={applyForm.usage_date} onChange={(e) => setApplyForm({ ...applyForm, usage_date: e.target.value })} />
                </div>
                <div>
                  <label className="inv-field-label">Meal Type</label>
                  <select className="inv-select" value={applyForm.meal_type} onChange={(e) => setApplyForm({ ...applyForm, meal_type: e.target.value })}>
                    {MEAL_TYPES.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
              </div>

              <label className="inv-field-label">Batch Multiplier (e.g. 0.5× = half batch, 2× = double)</label>
              <input className="inv-input" type="number" min="0.01" max="100" step="0.01" required value={applyForm.multiplier} onChange={(e) => setApplyForm({ ...applyForm, multiplier: e.target.value })} />
              <div className="inv-mult-pills">
                {['0.5', '1', '1.5', '2'].map((m) => (
                  <button key={m} type="button" className={`inv-mult-pill ${String(applyForm.multiplier) === m ? 'is-active' : ''}`} onClick={() => setApplyForm({ ...applyForm, multiplier: m })}>
                    {m}×
                  </button>
                ))}
              </div>

              <table className="inv-preview-table">
                <thead>
                  <tr><th>Ingredient</th><th>Deduct</th><th>Available</th></tr>
                </thead>
                <tbody>
                  {applyModal.items.map((ing) => {
                    const need = Number((Number(ing.quantity) * mult).toFixed(3));
                    const avail = Number(ing.current_qty || 0);
                    const isShort = need > avail;
                    return (
                      <tr key={ing.id}>
                        <td>{ing.item_name}</td>
                        <td className={isShort ? 'inv-short-text' : ''}>{fmtQty(need)} {ing.item_unit}</td>
                        <td>{fmtQty(avail)} {ing.item_unit}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="inv-modal-actions">
                <button type="button" className="inv-btn inv-btn-secondary" onClick={() => setApplyModal(null)}>Cancel</button>
                <button type="submit" className="inv-btn inv-btn-success" disabled={submitting || hasShortage}>
                  {submitting ? 'Deducting…' : (hasShortage ? 'Insufficient Stock' : 'Confirm & Deduct All')}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* ── Menu Item Link Modal ── */}
      {linkModal && (
        <div className="inv-modal" onClick={(e) => { if (e.target === e.currentTarget && !submitting) setLinkModal(null); }}>
          <form className="inv-modal-card is-wide" onSubmit={saveLinks}>
            <div className="inv-modal-header">
              <h2 className="inv-modal-title">Auto-Deduct Links: {linkModal.name}</h2>
              <button type="button" className="inv-close-btn" onClick={() => setLinkModal(null)}>
                <AppIcon name="close" size={15} />
              </button>
            </div>
            <p style={{ margin: '0 0 12px', fontSize: 13, color: '#54757c' }}>
              Specify how much stock is consumed per <strong>1 unit</strong> of {linkModal.name} sold. Leave empty to unlink all.
            </p>
            <div className="inv-row-list">
              {linkRows.map((row, idx) => (
                <div key={idx} className="inv-dyn-row is-two-col">
                  <select
                    className="inv-select"
                    value={row.item_id}
                    onChange={(e) => setLinkRows((prev) => prev.map((x, i) => (i === idx ? { ...x, item_id: e.target.value } : x)))}
                  >
                    <option value="">Select stock item</option>
                    {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                  </select>
                  <input
                    className="inv-input"
                    type="number"
                    min="0.001"
                    step="0.001"
                    placeholder="Qty per 1 unit"
                    value={row.qty_per_unit}
                    onChange={(e) => setLinkRows((prev) => prev.map((x, i) => (i === idx ? { ...x, qty_per_unit: e.target.value } : x)))}
                  />
                  <button
                    type="button"
                    className="inv-delete-icon-btn"
                    onClick={() => setLinkRows((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <AppIcon name="trash" size={14} />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="inv-btn inv-btn-secondary"
              style={{ marginTop: 10 }}
              onClick={() => setLinkRows((prev) => [...prev, { item_id: '', qty_per_unit: '' }])}
            >
              <AppIcon name="plus" size={14} />
              Add Ingredient Link
            </button>
            <div className="inv-modal-actions">
              <button type="button" className="inv-btn inv-btn-secondary" onClick={() => setLinkModal(null)}>Cancel</button>
              <button type="submit" className="inv-btn inv-btn-primary" disabled={submitting}>
                {submitting ? 'Saving…' : 'Save Links'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Record Weekly Purchase Modal ── */}
      {purchaseModal && (
        <div className="inv-modal" onClick={(e) => { if (e.target === e.currentTarget && !submitting) setPurchaseModal(false); }}>
          <form className="inv-modal-card" onSubmit={savePurchase}>
            <div className="inv-modal-header">
              <h2 className="inv-modal-title">Record Weekly Purchase</h2>
              <button type="button" className="inv-close-btn" onClick={() => setPurchaseModal(false)}>
                <AppIcon name="close" size={15} />
              </button>
            </div>

            <label className="inv-field-label">Stock Item *</label>
            <select className="inv-select" required value={purchaseForm.item_id} onChange={(e) => setPurchaseForm({ ...purchaseForm, item_id: e.target.value })}>
              <option value="">Select item</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>{i.name} ({i.category} · {fmtQty(i.current_qty)} {i.unit} left)</option>
              ))}
            </select>

            <div className="inv-field-row">
              <div>
                <label className="inv-field-label">Purchase Date *</label>
                <input className="inv-input" type="date" required value={purchaseForm.purchase_date} onChange={(e) => setPurchaseForm({ ...purchaseForm, purchase_date: e.target.value })} />
              </div>
              <div>
                <label className="inv-field-label">Quantity {selectedPurchaseItem ? `(${selectedPurchaseItem.unit})` : ''} *</label>
                <input className="inv-input" type="number" min="0.001" step="0.001" required placeholder="e.g. 25" value={purchaseForm.quantity} onChange={(e) => setPurchaseForm({ ...purchaseForm, quantity: e.target.value })} />
              </div>
            </div>

            <div className="inv-field-row">
              <div>
                <label className="inv-field-label">Cost / Unit (₹)</label>
                <input className="inv-input" type="number" min="0" step="0.01" placeholder="e.g. 220" value={purchaseForm.unit_cost} onChange={(e) => setPurchaseForm({ ...purchaseForm, unit_cost: e.target.value })} />
              </div>
              <div>
                <label className="inv-field-label">Total Expense (₹ override)</label>
                <input className="inv-input" type="number" min="0" step="0.01" placeholder="Auto-calculated" value={purchaseForm.total_expense} onChange={(e) => setPurchaseForm({ ...purchaseForm, total_expense: e.target.value })} />
              </div>
            </div>

            <div className="inv-calc-hint">
              <span>Calculated Expense ({selectedPurchaseItem?.category || 'Item'})</span>
              <span>{fmtCurrency(computedTotal)}</span>
            </div>

            <div className="inv-field-row">
              <div>
                <label className="inv-field-label">Supplier / Vendor</label>
                <input className="inv-input" placeholder="Optional" value={purchaseForm.supplier} onChange={(e) => setPurchaseForm({ ...purchaseForm, supplier: e.target.value })} />
              </div>
              <div>
                <label className="inv-field-label">Bill / Receipt No</label>
                <input className="inv-input" placeholder="Optional" value={purchaseForm.bill_ref} onChange={(e) => setPurchaseForm({ ...purchaseForm, bill_ref: e.target.value })} />
              </div>
            </div>

            <label className="inv-field-label">Notes</label>
            <input className="inv-input" placeholder="Optional notes" value={purchaseForm.notes} onChange={(e) => setPurchaseForm({ ...purchaseForm, notes: e.target.value })} />

            <div className="inv-modal-actions">
              <button type="button" className="inv-btn inv-btn-secondary" onClick={() => setPurchaseModal(false)}>Cancel</button>
              <button type="submit" className="inv-btn inv-btn-primary" disabled={submitting}>
                {submitting ? 'Saving…' : 'Save Purchase'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── Log Food Preparing / Usage Modal ── */}
      {usageModal && (
        <div className="inv-modal" onClick={(e) => { if (e.target === e.currentTarget && !submitting) setUsageModal(false); }}>
          <form className="inv-modal-card" onSubmit={saveUsage}>
            <div className="inv-modal-header">
              <h2 className="inv-modal-title">Log Food Preparing / Usage</h2>
              <button type="button" className="inv-close-btn" onClick={() => setUsageModal(false)}>
                <AppIcon name="close" size={15} />
              </button>
            </div>

            <label className="inv-field-label">Stock Item *</label>
            <select className="inv-select" required value={usageForm.item_id} onChange={(e) => setUsageForm({ ...usageForm, item_id: e.target.value })}>
              <option value="">Select item</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>{i.name} ({fmtQty(i.current_qty)} {i.unit} available)</option>
              ))}
            </select>

            <div className="inv-field-row">
              <div>
                <label className="inv-field-label">Date *</label>
                <input className="inv-input" type="date" required value={usageForm.usage_date} onChange={(e) => setUsageForm({ ...usageForm, usage_date: e.target.value })} />
              </div>
              <div>
                <label className="inv-field-label">Meal Type *</label>
                <select className="inv-select" value={usageForm.meal_type} onChange={(e) => setUsageForm({ ...usageForm, meal_type: e.target.value })}>
                  {MEAL_TYPES.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
            </div>

            <div className="inv-field-row">
              <div>
                <label className="inv-field-label">Entry Type</label>
                <select className="inv-select" value={usageForm.usage_type} onChange={(e) => setUsageForm({ ...usageForm, usage_type: e.target.value })}>
                  {USAGE_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </div>
              <div>
                <label className="inv-field-label">Qty Used {selectedUsageItem ? `(${selectedUsageItem.unit})` : ''} *</label>
                <input className="inv-input" type="number" min="0.001" step="0.001" required placeholder="e.g. 5" value={usageForm.quantity_used} onChange={(e) => setUsageForm({ ...usageForm, quantity_used: e.target.value })} />
              </div>
            </div>

            <label className="inv-field-label">Dish / Food Prepared *</label>
            <input className="inv-input" required placeholder="e.g. Chicken Biryani, Sambar, Meals" value={usageForm.dish_name} onChange={(e) => setUsageForm({ ...usageForm, dish_name: e.target.value })} />

            {selectedUsageItem && (
              <div className="inv-calc-hint">
                <span>Available Remaining</span>
                <span>{fmtQty(selectedUsageItem.current_qty)} {selectedUsageItem.unit}</span>
              </div>
            )}

            <label className="inv-field-label">Notes</label>
            <input className="inv-input" placeholder="Optional notes" value={usageForm.notes} onChange={(e) => setUsageForm({ ...usageForm, notes: e.target.value })} />

            <div className="inv-modal-actions">
              <button type="button" className="inv-btn inv-btn-secondary" onClick={() => setUsageModal(false)}>Cancel</button>
              <button type="submit" className="inv-btn inv-btn-success" disabled={submitting}>
                {submitting ? 'Logging…' : 'Log & Deduct Stock'}
              </button>
            </div>
          </form>
        </div>
      )}
    </AdminShell>
  );
}
