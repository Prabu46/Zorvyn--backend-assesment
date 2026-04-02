// Lightweight validation helpers — no external library needed

function validateUser(body, isUpdate = false) {
  const errors = [];

  if (!isUpdate) {
    if (!body.name?.trim()) errors.push('name is required');
    if (!body.email?.trim()) errors.push('email is required');
    if (!body.password || body.password.length < 6) errors.push('password must be at least 6 characters');
    if (!['viewer', 'analyst', 'admin'].includes(body.role)) errors.push('role must be viewer, analyst, or admin');
  } else {
    if (body.email !== undefined && !body.email?.trim()) errors.push('email cannot be empty');
    if (body.role !== undefined && !['viewer', 'analyst', 'admin'].includes(body.role)) {
      errors.push('role must be viewer, analyst, or admin');
    }
    if (body.status !== undefined && !['active', 'inactive'].includes(body.status)) {
      errors.push('status must be active or inactive');
    }
    if (body.password !== undefined && body.password.length < 6) {
      errors.push('password must be at least 6 characters');
    }
  }

  if (body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) {
    errors.push('email format is invalid');
  }

  return errors;
}

function validateRecord(body, isUpdate = false) {
  const errors = [];

  if (!isUpdate) {
    if (body.amount === undefined || body.amount === null) errors.push('amount is required');
    if (!body.type) errors.push('type is required');
    if (!body.category?.trim()) errors.push('category is required');
    if (!body.date) errors.push('date is required');
  }

  if (body.amount !== undefined) {
    const amount = parseFloat(body.amount);
    if (isNaN(amount) || amount <= 0) errors.push('amount must be a positive number');
  }

  if (body.type !== undefined && !['income', 'expense'].includes(body.type)) {
    errors.push('type must be income or expense');
  }

  if (body.date !== undefined && isNaN(Date.parse(body.date))) {
    errors.push('date must be a valid date (e.g. 2024-06-15)');
  }

  return errors;
}

// Express middleware wrapper
function validate(validatorFn, isUpdate = false) {
  return (req, res, next) => {
    const errors = validatorFn(req.body, isUpdate);
    if (errors.length > 0) {
      return res.status(400).json({ error: 'Validation failed', details: errors });
    }
    next();
  };
}

module.exports = { validateUser, validateRecord, validate };
