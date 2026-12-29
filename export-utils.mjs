const englishRegionNames = new Intl.DisplayNames(['en'], { type: 'region' });

function countryName(country) {
  if (country.region === 'TR') return 'Turkey';
  return englishRegionNames.of(country.region) ||
    country.name.replace(/\s+\([^)]*\).*$/, '');
}

export function inferCountryRegion(phone, countries) {
  const raw = String(phone ?? '').trim();
  const international = raw.startsWith('+')
    ? raw.slice(1).replace(/\D/g, '')
    : raw.startsWith('00')
      ? raw.slice(2).replace(/\D/g, '')
      : '';
  if (!international) return 'Unknown (not international format)';

  const matches = countries
    .filter((country) => international.startsWith(country.callingCode))
    .sort((left, right) => right.callingCode.length - left.callingCode.length);
  if (!matches.length) return 'Unknown (calling code not in offline list)';

  const callingCode = matches[0].callingCode;
  const candidates = matches.filter((country) => country.callingCode === callingCode);
  if (candidates.length === 1) return countryName(candidates[0]);

  const nationalNumber = international.slice(callingCode.length);
  const areaMatches = candidates.filter((country) =>
    country.areaCodes?.some((areaCode) => nationalNumber.startsWith(areaCode))
  );
  if (areaMatches.length === 1) return countryName(areaMatches[0]);

  if (callingCode === '1') {
    const unitedStates = candidates.find((country) => country.region === 'US');
    if (unitedStates) return countryName(unitedStates);
  }

  return candidates.map(countryName).join(' / ');
}

function inferCallingCode(phone, countries) {
  const raw = String(phone ?? '').trim();
  const international = raw.startsWith('+')
    ? raw.slice(1).replace(/\D/g, '')
    : raw.startsWith('00')
      ? raw.slice(2).replace(/\D/g, '')
      : '';
  return countries
    .filter((country) => international.startsWith(country.callingCode))
    .sort((left, right) => right.callingCode.length - left.callingCode.length)[0]
    ?.callingCode ?? '';
}

function safeSourceName(sourceNames) {
  const names = sourceNames
    .map((sourceName) => String(sourceName ?? '').trim())
    .filter(Boolean);
  if (names.length > 1) return `${names.length}-selected`;
  const name = names
    .join('')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+|[. ]+$/g, '')
    .slice(0, 100)
    .replace(/[. ]+$/g, '');
  if (!name) return 'contacts';
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)
    ? `_${name}`
    : name;
}

function escapeVCard(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/([,;])/g, '\\$1');
}

function toVCard(rows) {
  return rows.map((row) => {
    const card = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${escapeVCard(row.Name)}`,
      `TEL;TYPE=CELL:${escapeVCard(row.Number)}`,
      `X-COUNTRY-REGION:${escapeVCard(row['Country/Region'])}`
    ];
    if (row.Group) card.push(`X-GROUP:${escapeVCard(row.Group)}`);
    if (row['Is Admin']) card.push('X-GROUP-ADMIN:TRUE');
    if (row['Last Msg Status']) card.push(`X-LAST-MSG-STATUS:${escapeVCard(row['Last Msg Status'])}`);
    card.push('END:VCARD');
    return card.join('\r\n');
  }).join('\r\n');
}

function makeRows(contacts, countries) {
  return contacts.map((contact) => {
    const phone = String(contact.phone ?? '');
    const digits = phone.replace(/\D/g, '');
    return {
      Name: String(contact.name ?? ''),
      Number: phone,
      'Country Code': inferCallingCode(phone, countries),
      'Country/Region': inferCountryRegion(phone, countries),
      'Phone Number': digits,
      'Formatted Phone': phone,
      'Is My Contact': contact.isMyContact ?? '',
      'Saved Name': String(contact.savedName ?? ''),
      'Public Name': String(contact.publicName ?? ''),
      Group: String(contact.group ?? ''),
      'Group Name': String(contact.group ?? ''),
      'Is Admin': contact.isAdmin ?? false,
      'Is Business': contact.isBusiness ?? false,
      'Is Blocked': contact.isBlocked ?? '',
      'Last Msg Status': String(contact.lastMessageStatus ?? '')
    };
  });
}

export function createExportFile(
  format,
  contacts,
  xlsxLibrary,
  countries = [],
  sourceNames = []
) {
  const rows = makeRows(contacts, countries);
  const sourcePart = safeSourceName(sourceNames);
  const baseName = `whatsapp-contacts-${sourcePart}-${new Date().toISOString().slice(0, 10)}`;

  switch (format) {
    case 'xlsx': {
      if (!xlsxLibrary?.utils || typeof xlsxLibrary.write !== 'function') {
        throw new Error('The bundled spreadsheet library did not load.');
      }
      const workbook = xlsxLibrary.utils.book_new();
      const sheet = xlsxLibrary.utils.json_to_sheet(rows);
      xlsxLibrary.utils.book_append_sheet(workbook, sheet, 'Contacts');
      return {
        data: xlsxLibrary.write(workbook, { bookType: 'xlsx', type: 'array' }),
        extension: 'xlsx',
        filename: `${baseName}.xlsx`,
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      };
    }
    case 'vcf':
      return {
        data: toVCard(rows),
        extension: 'vcf',
        filename: `${baseName}.vcf`,
        mimeType: 'text/vcard;charset=utf-8'
      };
    default:
      throw new Error('Choose Excel or VCard format.');
  }
}
