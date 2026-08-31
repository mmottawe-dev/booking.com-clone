/**
 * Inlines src/scrollspy.css and src/scrollspy.js into src/index.html and
 * writes dist/index.html — a single self-contained file that can be dropped
 * anywhere, including hosts that block external requests.
 *
 * src/ stays the source of truth; dist/ is generated. Run `node build.js`
 * after editing either source file.
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, 'src');
const DIST = path.join(__dirname, 'dist');

const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(SRC, 'scrollspy.css'), 'utf8');
const js = fs.readFileSync(path.join(SRC, 'scrollspy.js'), 'utf8');

// A literal </script> inside the JS would close the tag early. None is
// present today; escaping keeps that true if one is ever added.
const safeJs = js.replace(/<\/script>/gi, '<\\/script>');

const LINK = '<link rel="stylesheet" href="./scrollspy.css" />';
const SCRIPT = '<script src="./scrollspy.js"></script>';

if (!html.includes(LINK) || !html.includes(SCRIPT)) {
  console.error('build failed: expected stylesheet/script tags not found in src/index.html');
  process.exit(1);
}

const out = html
  .replace(LINK, '<style>\n' + css.trim() + '\n</style>')
  .replace(SCRIPT, '<script>\n' + safeJs.trim() + '\n</script>');

fs.mkdirSync(DIST, { recursive: true });
const target = path.join(DIST, 'index.html');
fs.writeFileSync(target, out);

console.log('wrote ' + path.relative(process.cwd(), target) + ' (' + out.length + ' bytes)');

// `node build.js --fragment <path>` writes the same page without the
// document scaffolding, for hosts that supply their own <head> and <body>
// wrapper. Generated from the same source so it cannot drift from dist/.
const fragmentFlag = process.argv.indexOf('--fragment');
if (fragmentFlag !== -1) {
  const dest = process.argv[fragmentFlag + 1];
  if (!dest) {
    console.error('--fragment needs an output path');
    process.exit(1);
  }

  const title = (out.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || 'Scrollspy';
  const head = out.slice(out.indexOf('<head>'), out.indexOf('</head>'));
  const style = (head.match(/<style>[\s\S]*?<\/style>/i) || [])[0] || '';
  const body = out.slice(out.indexOf('<body>') + '<body>'.length, out.lastIndexOf('</body>'));

  const fragment =
    '<title>' + title + '</title>\n' + style + '\n' + body.trim() + '\n';

  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, fragment);
  console.log('wrote ' + dest + ' (' + fragment.length + ' bytes, fragment)');
}
