const { resolve } = require('node:path');

require('dotenv').config({ path: resolve(__dirname, '../.env') });

module.exports = require('./app.json');
