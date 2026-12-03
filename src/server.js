const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const path = require('path');
const config = require('./config');
const routes = require('./routes');
const { errorHandler, notFoundHandler } = require('./middlewares/errorHandler');
const { seedDatabase } = require('./database/seed');

// Inisialisasi dan seed database jika belum ada
seedDatabase();

const app = express();

// Middlewares
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

if (config.nodeEnv !== 'test') {
  app.use(morgan('dev'));
}

// Static files untuk Interactive API Test & Dashboard
app.use(express.static(path.join(__dirname, '../public')));

// API Routes
app.use('/api', routes);

// 404 Handler
app.use(notFoundHandler);

// Global Error Handler
app.use(errorHandler);

if (process.env.NODE_ENV !== 'test') {
  app.listen(config.port, () => {
    console.log(`=======================================================`);
    console.log(`🚀 Server Backend Aplikasi Parkir berjalan di port ${config.port}`);
    console.log(`🌐 Dashboard & Dokumentasi API: http://localhost:${config.port}`);
    console.log(`📡 Base API Endpoint: http://localhost:${config.port}/api`);
    console.log(`=======================================================`);
  });
}

module.exports = app;
