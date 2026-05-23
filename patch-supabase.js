const fs = require('fs');
const files = [
  'node_modules/@supabase/supabase-js/dist/index.cjs',
  'node_modules/@supabase/supabase-js/dist/index.mjs',
  'node_modules/@supabase/postgrest-js/dist/module/extract.js',
  'node_modules/@supabase/postgrest-js/dist/main/extract.js'
];
files.forEach(f => {
  if (fs.existsSync(f)) {
    let code = fs.readFileSync(f, 'utf8');
    // Replace with or without space
    code = code.replace(/import\(\/\* webpackIgnore: true \*\/ \/\* turbopackIgnore: true \*\/ \/\* @vite-ignore \*\/\s*OTEL_PKG\)/g, 'Promise.reject(new Error("disabled"))');
    fs.writeFileSync(f, code);
    console.log('Patched ' + f);
  }
});
