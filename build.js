const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');
const LAYOUTS_DIR = path.join(ROOT, '_layouts');
const INCLUDES_DIR = path.join(ROOT, '_includes');
const ASSETS_DIR = path.join(ROOT, 'assets');
const PAGES = ['index.html', 'pemasukan.html', 'pengeluaran.html'];

function parseFrontMatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { data: {}, content: raw };
  }
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    if (key) data[key] = val;
  }
  return { data, content: match[2] };
}

function renderTemplate(template, page, content) {
  let out = template;

  // Resolve {% include file.html %} recursively (bounded depth)
  for (let i = 0; i < 5; i++) {
    const next = out.replace(/\{%\s*include\s+([^\s%]+)\s*%\}/g, (_, file) => {
      const includePath = path.join(INCLUDES_DIR, file);
      return fs.readFileSync(includePath, 'utf8');
    });
    if (next === out) break;
    out = next;
  }

  // Replace {{ content }} before evaluating page tags so content can also use them
  if (content !== undefined) {
    out = out.replace(/\{\{\s*content\s*\}\}/g, () => content);
  }

  // Resolve {% if page.key == 'value' %}...{% endif %}
  out = out.replace(
    /\{%\s*if\s+page\.([a-zA-Z0-9_]+)\s*==\s*['"]([^'"]*)['"]\s*%\}([\s\S]*?)\{%\s*endif\s*%\}/g,
    (_, key, expected, body) => (page[key] === expected ? body : '')
  );

  // Resolve {{ page.key }}
  out = out.replace(/\{\{\s*page\.([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) =>
    Object.prototype.hasOwnProperty.call(page, key) ? page[key] : ''
  );

  return out;
}

function build() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  for (const pageFile of PAGES) {
    const raw = fs.readFileSync(path.join(ROOT, pageFile), 'utf8');
    const { data: page, content } = parseFrontMatter(raw);
    const renderedContent = renderTemplate(content, page);

    let html = renderedContent;
    if (page.layout) {
      const layoutPath = path.join(LAYOUTS_DIR, `${page.layout}.html`);
      const layoutRaw = fs.readFileSync(layoutPath, 'utf8');
      html = renderTemplate(layoutRaw, page, renderedContent);
    }

    fs.writeFileSync(path.join(DIST, pageFile), html, 'utf8');
  }

  if (fs.existsSync(ASSETS_DIR)) {
    fs.cpSync(ASSETS_DIR, path.join(DIST, 'assets'), { recursive: true });
  }

  console.log(`Built ${PAGES.length} pages to dist/`);
}

if (require.main === module) {
  build();
}

module.exports = { build };
