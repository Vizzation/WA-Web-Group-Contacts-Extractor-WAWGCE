# WA Web Group Contacts Extractor WAWGCE

A Manifest V3 browser extension for selecting WhatsApp groups and exporting
their participants to Excel (`.xlsx`) or VCard (`.vcf`) files.

The extension is designed for WhatsApp Web in Chromium-based browsers. The
installation steps below cover Google Chrome and Microsoft Edge.

## Features

- Lists regular WhatsApp groups and their participant counts.
- Search by group name and sort by name or participant count.
- Select individual groups or select all groups currently shown by the search.
- Includes group admins by default and marks admin status in the export.
- Exports selected group participants as Excel or VCard.
- Infers country/region names in English using bundled country-code data.
- Generates the export in the browser; there is no extension account or export
  service.

## Installation

This repository is loaded as an unpacked extension:

1. Download and extract this repository, or clone it.
2. Open `chrome://extensions/` in Chrome or `edge://extensions/` in Edge.
3. Turn on **Developer mode**.
4. Choose **Load unpacked**.
5. Select the extension folder containing `manifest.json`.

The repository includes its bundled runtime files, so Node.js is not required
to install and use the extension.

## Usage

1. Open [WhatsApp Web](https://web.whatsapp.com/) and sign in.
2. Open the extension from the browser toolbar.
3. Wait for the group list and participant counts to load.
4. Search or sort the list, then select the groups to export. **Select all
   shown** selects only the groups currently visible after searching.
5. Choose **Excel** or **VCard**, then choose **Export selected contacts**.

Use **Refresh** in the group list to reload the groups. A group can still be
selected and exported when its participant count is unavailable.

## Export contents

### Excel

The workbook includes available contact names and phone numbers, country
calling codes and English country/region names, saved and public names, contact
and business flags, group names, admin status, and group read/unread status.
Phone numbers are included in formatted and digits-only forms. If WhatsApp does
not provide a business flag, the export treats it as a regular (non-business)
number.

The read/unread value describes the group's status in WhatsApp. It does not
include message text or message history.

### VCard

VCard exports include each contact's name and phone number, with country/region,
group, admin, and read/unread information where available. Some contact apps
may not display custom VCard fields.

Export filenames include the group name when exporting one group. For multiple
groups, the filename uses a selected-group count. Files are created as browser
downloads on your device.

## Privacy and local processing

- The extension uses only the `activeTab` and `scripting` permissions.
- It runs its reader in the active WhatsApp Web tab after you open the popup.
- WA-JS, the spreadsheet library, and country-code data are bundled with the
  extension; they are not downloaded from an export server at runtime.
- The extension does not send exported contact data to an export service or
  store the contact list in extension storage.
- WA-JS Google Analytics is disabled before its bundle is injected, and its
  optional link-preview service list is empty. If a different WA-JS instance is
  already active with incompatible privacy settings, the extension stops
  rather than reusing it.

“Local” describes the extension's processing and export. WhatsApp Web still
communicates with WhatsApp's servers, and the extension requires an active,
signed-in WhatsApp Web session.

## Limitations

- Only regular groups are supported. Communities, direct chats, labels, and
  country-filtered exports are not included.
- Only Excel and VCard formats are offered; CSV and JSON are not supported.
- Participants without a usable phone number in WhatsApp's page data are
  omitted.
- A group count may be unavailable if WhatsApp does not return it in time; this
  does not prevent selecting the group for export.
- Country inference may be ambiguous for shared calling codes.
- The current extension code does not impose a fixed 500-contact cap. The
  results still depend on the participant data WhatsApp makes available.
- WhatsApp Web or WA-JS updates may change the page integration and require an
  extension update.

## Development

The generated WA-JS bundle is included. To regenerate it, install the pinned
development dependency and run the vendor script:

```sh
npm ci
npm run vendor:wa-js
```

The bundled WA-JS license is in
[`vendor/WPPConnect-WA-JS-LICENSE.txt`](vendor/WPPConnect-WA-JS-LICENSE.txt).

Run the test suite with Node.js:

```sh
node --test tests/export-utils.test.mjs tests/whatsapp-page-api.test.mjs tests/group-list-utils.test.mjs
```

## Responsible use

Export contact information only when you have a legitimate reason and the
appropriate permission. Handle downloaded contact files carefully and follow
applicable privacy laws and WhatsApp's terms.
