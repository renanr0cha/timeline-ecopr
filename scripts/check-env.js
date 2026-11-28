#!/usr/bin/env node
/**
 * Checks that the public configuration the app needs is present, either in
 * the environment (EAS builds, CI) or in a local .env file (development).
 * Run with: node scripts/check-env.js
 */

const fs = require('fs');
const path = require('path');

const REQUIRED = ['EXPO_PUBLIC_API_URL'];

function readDotEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return {};

  const values = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return values;
}

const values = { ...readDotEnv(), ...process.env };
const missing = REQUIRED.filter((name) => !values[name]);

if (missing.length > 0) {
  console.error('Missing required configuration:');
  missing.forEach((name) => console.error(`  - ${name}`));
  console.error('\nCopy .env.example to .env and fill in the values,');
  console.error('or set them as EAS environment variables for cloud builds.');
  process.exit(1);
}

if (!/^https?:\/\//.test(values.EXPO_PUBLIC_API_URL)) {
  console.warn('Warning: EXPO_PUBLIC_API_URL should start with http:// or https://');
}

console.log('Configuration looks complete.');
