const pool = require('../config/db');

exports.getAllSlots = async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM meal_slots ORDER BY meal_type, slot_name'
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.getSlotsByMealType = async (req, res) => {
  const { meal_type } = req.params;
  try {
    const result = await pool.query(
      'SELECT * FROM meal_slots WHERE meal_type = $1 AND is_active = true ORDER BY slot_name',
      [meal_type]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.createSlot = async (req, res) => {
  const { meal_type, slot_name, start_time, end_time } = req.body;
  try {
    const result = await pool.query(
      'INSERT INTO meal_slots (meal_type, slot_name, start_time, end_time) VALUES ($1, $2, $3, $4) RETURNING *',
      [meal_type, slot_name, start_time, end_time]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.updateSlot = async (req, res) => {
  const { id } = req.params;
  const { meal_type, slot_name, start_time, end_time, is_active } = req.body;
  try {
    const result = await pool.query(
      'UPDATE meal_slots SET meal_type=$1, slot_name=$2, start_time=$3, end_time=$4, is_active=$5 WHERE id=$6 RETURNING *',
      [meal_type, slot_name, start_time, end_time, is_active, id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

exports.deleteSlot = async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query('DELETE FROM meal_slots WHERE id=$1', [id]);
    res.json({ message: 'Slot deleted' });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};