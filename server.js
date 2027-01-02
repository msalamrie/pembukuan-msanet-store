const express = require('express');
const path = require('path');
const { build } = require('./build');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const DIST = path.join(__dirname, 'dist');

// Ensure dist/ is built from templates before serving
build();

const app = express();
app.use(express.static(DIST, { extensions: ['html'] }));

app.get('*', (req, res) => {
  res.sendFile(path.join(DIST, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Kas Warung server listening on http://${HOST}:${PORT}`);
});
