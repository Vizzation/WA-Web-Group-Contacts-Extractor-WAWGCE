# WA Web Group Contacts Extractor WAWGCE

A Chrome/Chromium extension that extracts available contact information from
selected regular WhatsApp group chats on WhatsApp Web and exports it to an
Excel workbook or VCard file.

**Current version:** 1.2.0

The extension is designed for Manifest V3 Chromium browsers, including:

- Google Chrome
- Microsoft Edge
- Brave
- Opera
- Vivaldi

The installation steps below cover Google Chrome and Microsoft Edge. Other
Chromium-based browsers may require compatibility testing.

---

## Installation

### Option 1: Install from Microsoft Edge Add-ons

Install from the Edge Add-ons Store:

👉 https://microsoftedge.microsoft.com/addons/detail/wa-group-contacts-extract/pkopoomjfajbmibjjdcjgmolkikhcfcj

Click **Get** and follow the installation prompts. The store listing may be
published separately from the GitHub release.

### Option 2: Load an unpacked extension

Download and extract the ZIP attached to the GitHub release, or clone this
repository. Then follow the steps for your browser.

#### Microsoft Edge

1. Open:

   ```
   edge://extensions/
   ```

2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select the extracted extension folder containing `manifest.json`.

#### Google Chrome

1. Open:

   ```
   chrome://extensions/
   ```

2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select the extracted extension folder containing `manifest.json`.

---

## Usage

1. Open WhatsApp Web:

   https://web.whatsapp.com

2. Sign in to your WhatsApp account.
3. Click the extension icon in your browser toolbar. The extension loads your
   regular groups automatically.
4. Search or sort the list, then select the groups to export. **Select all
   shown** selects only the groups visible in the current search.
5. Choose **Excel** or **VCard**.
6. Click **Export selected contacts**.

Group admins are included automatically and marked in the exported file. Use
**Refresh** in the group list to reload the groups.

---

## Output

The extension creates one of these files in your browser's download location:

- **Excel (`.xlsx`)** — one contact per row, with available names and phone
  numbers, formatted and digits-only number forms, country calling code and
  English country/region name, saved/public names, contact/business/blocked
  flags, group, admin status, and group read/unread status.
- **VCard (`.vcf`)** — one contact card per exported contact, with the name and
  number plus country/region and group details where available. Admin and
  read/unread status are included as custom VCard fields; some contact apps may
  not display custom fields.

The read/unread value describes the group's status in WhatsApp. It is not the
last message text or message history. If WhatsApp does not provide a business
flag, the Excel export assumes the number is not a business number.

Excel already has one contact per row, so no transposing is needed to get a
vertical list of contacts. CSV and JSON exports are not available.

Filenames include the selected group name when exporting one group. Exports of
multiple groups use a count-based filename.

---

## Local Processing and Privacy

- The extension uses only the `activeTab` and `scripting` permissions and runs
  its reader in the active WhatsApp Web tab after you open the popup.
- WA-JS, the spreadsheet library, and country-code data are bundled with the
  extension; they are not downloaded from an export service at runtime.
- The extension processes the selected contacts in the browser. It does not
  send the exported contact list to an export service or store it in extension
  storage.
- WA-JS Google Analytics is disabled before its bundle is injected, and its
  optional link-preview service list is empty. If a different WA-JS instance is
  already active with incompatible privacy settings, the extension stops
  rather than reusing it.

“Local” refers to the extension's processing and file generation. WhatsApp Web
still communicates with WhatsApp's servers, and an active signed-in WhatsApp
Web session is required.

---

## Known Limitations

- The extension exports regular groups only. Communities, direct chats, labels,
  and country-filtered exports are not supported.
- Participants without a usable phone number in WhatsApp's page data are
  omitted.
- A group can still be selected and exported when its participant count is
  unavailable.
- Country inference may be ambiguous for shared calling codes.
- The current code does not impose a fixed 500-contact export limit. The result
  depends on the participant data WhatsApp makes available.
- WhatsApp Web or WA-JS updates may change the page integration and require an
  extension update.

---

## Development and Tests

The generated WA-JS bundle is included. To regenerate it, install the pinned
development dependency and run:

```sh
npm ci
npm run vendor:wa-js
```

The bundled WA-JS license is included at
[`vendor/WPPConnect-WA-JS-LICENSE.txt`](vendor/WPPConnect-WA-JS-LICENSE.txt).

Run the tests with Node.js:

```sh
node --test tests/export-utils.test.mjs tests/whatsapp-page-api.test.mjs tests/group-list-utils.test.mjs
```

Contributions and pull requests are welcome.

---

## Disclaimer

This project is not affiliated with or endorsed by WhatsApp. Use it responsibly
and only export or process contact information when you have an appropriate
reason and permission. Handle downloaded contact files carefully and follow
applicable privacy laws and WhatsApp's terms.
