require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const authRoutes = require('./routes/auth/authRoutes');
const adminRoutes = require('./routes/admin/adminRoutes');
const landingpageRoutes = require('./routes/landingpage/landingpageRoutes');
const studentRoutes = require('./routes/student/studentRoutes');
const coachRoutes   = require('./routes/coach/coachRoutes');
const parentRoutes  = require('./routes/parent/parentRoutes');
const errorHandler = require('./middleware/errorHandler');
const bandBookingService = require('./services/admin/bandBookingService');

const app = express();
const PORT = process.env.PORT || 3000;
const expireBandRequests = () => {
  bandBookingService.expirePastPending().catch(error => {
    console.error('Unable to expire overdue band booking requests:', error);
  });
  bandBookingService.expireCoachResponses().catch(error => {
    console.error('Unable to release band booking request holds after the coach response deadline:', error);
  });
};

app.use(cors());
app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/landingpage', landingpageRoutes);
app.use('/api/student', studentRoutes);
app.use('/api/coach',   coachRoutes);
app.use('/api/parent',  parentRoutes);

const distPath = path.join(__dirname, '..', 'frontend', 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get(/.*/, (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.use(errorHandler);

expireBandRequests();
setInterval(expireBandRequests, 60_000);

app.listen(PORT, () => {
  console.log(`RemDrumStudio running at http://localhost:${PORT}`);
});