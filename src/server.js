const app = require("./app");

const port = process.env.PORT || 5001;
app.listen(port, (error) => {
  if (error) throw error;
  console.log(`Server running on http://localhost:${port}`);
});