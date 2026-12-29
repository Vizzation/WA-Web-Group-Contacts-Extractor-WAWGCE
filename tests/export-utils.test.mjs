import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createExportFile, inferCountryRegion } from '../export-utils.mjs';

const sampleContacts = [
  { name: 'Member A', phone: '+1 (415) 555-0100' },
  { name: 'Member B', phone: '+44 20 7946 0958' }
];
const countrySandbox = { globalThis: {} };
runInNewContext(
  readFileSync(new URL('../country-codes.js', import.meta.url), 'utf8'),
  countrySandbox
);
const countryCodes = countrySandbox.globalThis.WA_COUNTRY_CODES;
const mockXlsx = () => {
  const workbook = {};
  return {
    utils: {
      book_new: () => workbook,
      json_to_sheet: (rows) => ({ rows }),
      book_append_sheet: (book, sheet, name) => Object.assign(book, { sheet, name })
    },
    write: (book, options) => {
      assert.equal(book.name, 'Contacts');
      assert.equal(options.bookType, 'xlsx');
      return new Uint8Array([80, 75, 3, 4]);
    },
    workbook
  };
};

test('bundles a local country/territory list with unique region codes', () => {
  assert.ok(countryCodes.length >= 200);
  assert.equal(new Set(countryCodes.map(({ region }) => region)).size, countryCodes.length);
  assert.equal(countryCodes.find(({ region }) => region === 'US')?.callingCode, '1');
  assert.equal(countryCodes.find(({ region }) => region === 'GB')?.callingCode, '44');
});

test('infers a country from an international number and shared-code area data', () => {
  assert.equal(
    inferCountryRegion('+1 (416) 555-0100', countryCodes),
    'Canada'
  );
  assert.equal(
    inferCountryRegion('+1 242 555 0100', countryCodes),
    'Bahamas'
  );
  assert.equal(
    inferCountryRegion('+44 20 7946 0958', countryCodes),
    'Guernsey / Isle of Man / Jersey / United Kingdom'
  );
  assert.match(inferCountryRegion('2025550100', countryCodes), /not international/);
});

test('exports country names in English without native-language aliases', () => {
  assert.equal(inferCountryRegion('+49 151 23456789', countryCodes), 'Germany');
  assert.equal(inferCountryRegion('+91 9876543210', countryCodes), 'India');
  assert.equal(inferCountryRegion('+92 300 1234567', countryCodes), 'Pakistan');
  assert.equal(inferCountryRegion('+90 532 1234567', countryCodes), 'Turkey');
});

test('creates an XLSX workbook without an index or message details', () => {
  const xlsx = mockXlsx();
  const contact = {
    name: 'Member',
    phone: '+1 416 555 0100',
    isMyContact: true,
    savedName: 'Saved member',
    publicName: 'Public member',
    group: 'Family',
    isAdmin: true,
    isBusiness: false,
    isBlocked: false,
    lastMessageStatus: 'Unread'
  };
  const file = createExportFile('xlsx', [contact], xlsx, countryCodes, ['Family']);

  assert.equal(file.extension, 'xlsx');
  assert.deepEqual([...file.data], [80, 75, 3, 4]);
  assert.match(file.filename, /^whatsapp-contacts-Family-\d{4}-\d{2}-\d{2}\.xlsx$/);
  assert.deepEqual(xlsx.workbook.sheet.rows, [{
    Name: 'Member',
    Number: '+1 416 555 0100',
    'Country Code': '1',
    'Country/Region': 'Canada',
    'Phone Number': '14165550100',
    'Formatted Phone': '+1 416 555 0100',
    'Is My Contact': true,
    'Saved Name': 'Saved member',
    'Public Name': 'Public member',
    Group: 'Family',
    'Group Name': 'Family',
    'Is Admin': true,
    'Is Business': false,
    'Is Blocked': false,
    'Last Msg Status': 'Unread'
  }]);
  assert.ok(!Object.hasOwn(xlsx.workbook.sheet.rows[0], 'index'));
});

test('includes only group and status metadata in VCard', () => {
  const file = createExportFile('vcf', [{
    name: 'Lee, Jr.\nTeam',
    phone: '+1 416 555 0100',
    group: 'Work team',
    isAdmin: true,
    lastMessageStatus: 'Read'
  }], null, countryCodes);

  assert.match(file.data, /FN:Lee\\, Jr\.\\nTeam/);
  assert.match(file.data, /TEL;TYPE=CELL:\+1 416 555 0100/);
  assert.match(file.data, /X-GROUP:Work team/);
  assert.match(file.data, /X-GROUP-ADMIN:TRUE/);
  assert.match(file.data, /X-COUNTRY-REGION:Canada/);
  assert.match(file.data, /X-LAST-MSG-STATUS:Read/);
  assert.doesNotMatch(file.data, /NOTE:|X-LAST-MSG-DATE:|X-LAST-MSG-TYPE:/);
});

test('assumes non-business when WhatsApp does not provide a business flag', () => {
  const xlsx = mockXlsx();
  createExportFile('xlsx', [{ name: 'Member', phone: '+1 416 555 0100' }], xlsx, countryCodes);
  assert.equal(xlsx.workbook.sheet.rows[0]['Is Business'], false);
});

test('makes source names safe and bounded for Windows filenames', () => {
  const file = createExportFile(
    'vcf',
    sampleContacts,
    null,
    countryCodes,
    ['Group: / Family?']
  );
  assert.match(file.filename, /^whatsapp-contacts-Group_ _ Family_-\d{4}-\d{2}-\d{2}\.vcf$/);
  assert.doesNotMatch(file.filename, /[<>:"/\\|?*]/);

  const reservedName = createExportFile('vcf', sampleContacts, null, countryCodes, ['CON']);
  assert.match(reservedName.filename, /^whatsapp-contacts-_CON-\d{4}-\d{2}-\d{2}\.vcf$/);

  const multipleSources = createExportFile(
    'xlsx',
    sampleContacts,
    mockXlsx(),
    countryCodes,
    ['Very long group name one', 'Very long group name two']
  );
  assert.match(
    multipleSources.filename,
    /^whatsapp-contacts-2-selected-\d{4}-\d{2}-\d{2}\.xlsx$/
  );
});

test('does not offer CSV or JSON export formats', () => {
  assert.throws(() => createExportFile('csv', sampleContacts, null, countryCodes), /Excel or VCard/);
  assert.throws(() => createExportFile('json', sampleContacts, null, countryCodes), /Excel or VCard/);
});
