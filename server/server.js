const app = require('./app');
const config = require('./config');

const PORT = config.PORT;

app.listen(PORT, () => {
  console.log(`\n======================================================`);
  console.log(`🚀 SecureID IAM Server running on: http://localhost:${PORT}`);
  console.log(`🔒 IAM Demo User: priya.sharma@email.com / Password@123`);
  console.log(`📡 Simulating Email/SMS OTPs to console and /api/dev/simulations`);
  console.log(`======================================================\n`);
});
