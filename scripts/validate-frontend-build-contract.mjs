import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
let passed = 0;
let failed = 0;

function read(file) {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

function check(name, condition) {
  if (condition) {
    passed += 1;
    console.log(`PASS: ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL: ${name}`);
  }
}

const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));

const envFile = fs.existsSync(path.join(root, '.env.example'))
  ? '.env.example'
  : '.env.production.example';

const env = read(envFile);
const readme = read('README.md');
const vite = read('vite.config.ts');

check(
  'internal package identity remains consistent',
  pkg.name === 'kayard' &&
    lock.name === pkg.name &&
    lock.packages?.['']?.name === pkg.name
);

check(
  'Node engine matches repository minimum',
  pkg.engines?.node === '>=22.22.2 <23' && lock.packages?.['']?.engines?.node === pkg.engines.node && read('.nvmrc').trim() === '22.22.2'
);

check(
  'root environment template identifies KAYARD',
  env.includes('KAYARD frontend build-time contract') &&
    !env.includes('GEMINI_API_KEY') &&
    !env.includes('AI Studio')
);

check(
  'frontend environment template exposes canonical API contract',
  env.includes('VITE_API_URL=/api') &&
    env.includes('VITE_SOCKET_URL=https://api.kayard.co.ke') &&
    env.includes('VITE_PUBLIC_URL=https://www.kayard.co.ke')
);

check(
  'frontend environment template contains no service-role key',
  !env.includes('SUPABASE_SERVICE_KEY') &&
    !env.includes('SERVICE_ROLE')
);

check(
  'README identifies KAYARD as the repository',
  readme.startsWith('# KAYARD') &&
    !readme.includes('Run and deploy your AI Studio app') &&
    !readme.includes('ai.studio/apps/')
);

check(
  'README preserves custom application authentication architecture',
  readme.includes('users` / `user_auth') &&
    readme.includes('Supabase Auth is not used')
);

check(
  'Vite config has no AI Studio-specific messaging',
  !vite.includes('AI Studio')
);

check(
  'deployment config contains no example.com placeholder',
  !read('vercel.json').includes('example.com') &&
    !read('render.yaml').includes('example.com')
);

check(
  'phase 58 validator remains present',
  fs.existsSync(path.join(root, 'scripts/validate-repository-build-contract.mjs'))
);

console.log(`\nPhase 59 validation: ${passed}/${passed + failed} checks passed.`);

if (failed) {
  process.exit(1);
}