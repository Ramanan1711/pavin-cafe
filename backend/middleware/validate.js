const { ZodError } = require('zod');

// validate({ body: schema, params: schema, query: schema })
// Replaces req.body/params/query with the parsed (and coerced) result.
function validate(schemas) {
  return (req, res, next) => {
    try {
      for (const key of ['body', 'params', 'query']) {
        if (schemas[key]) req[key] = schemas[key].parse(req[key] ?? {});
      }
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        return res.status(400).json({
          message: 'Invalid request',
          errors: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        });
      }
      next(err);
    }
  };
}

module.exports = { validate };
