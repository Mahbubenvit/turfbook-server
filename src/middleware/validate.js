// zod schema দিয়ে req.body যাচাই করে
const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    const issue = result.error.issues[0];
    return res.status(400).json({ message: `${issue.path.join(".") || "body"}: ${issue.message}` });
  }
  req.body = result.data; // schema-র বাইরের field বাদ পড়ে যায়
  next();
};

module.exports = validate;
