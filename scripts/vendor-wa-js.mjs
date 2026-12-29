import { access, copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const packagePath = join(root, 'node_modules', '@wppconnect', 'wa-js');
const vendorPath = join(root, 'vendor');

await mkdir(vendorPath, { recursive: true });
await copyFile(
  join(packagePath, 'dist', 'wppconnect-wa.js'),
  join(vendorPath, 'wppconnect-wa.js')
);
await copyFile(join(packagePath, 'LICENSE'), join(vendorPath, 'WPPConnect-WA-JS-LICENSE.txt'));

try {
  await access(join(packagePath, 'NOTICE'));
  await copyFile(join(packagePath, 'NOTICE'), join(vendorPath, 'WPPConnect-WA-JS-NOTICE.txt'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

console.log('Prepared the locally bundled WPPConnect WA-JS runtime and license.');
