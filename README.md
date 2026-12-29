# Family Tree 2.0.1

Family Tree is an offline genealogy editor in one HTML file. The editor, charts, family book and research tools all use the same open archive. Select a person, edit a fact and switch views to see the change. Undo and redo work across the archive.

[Open Family Tree](https://serhiishtokal.github.io/family-tree/) or [download FamilyTree.html](https://github.com/serhiishtokal/family-tree/releases/latest/download/FamilyTree.html) and open it in a browser to work offline. The app starts empty. Save your family records in a separate archive. [See the release history](https://github.com/serhiishtokal/family-tree/releases).

**Version 2 opens only version 2 `.familytree` archives.** Keep your original backups. To open a version 1 archive, use [Family Tree 1.1.0](https://github.com/serhiishtokal/family-tree/releases/tag/v1.1.0). GEDCOM is available for exchanging records, but some attachments and app-specific details may be lost.

**Українською** — відкрийте локальний файл `FamilyTree.html` та виберіть «Українська». Створіть дерево, відкрийте архів `.familytree` версії 2 або імпортуйте файл GEDCOM. Перш ніж закрити вкладку, натисніть «Зберегти». Усі дерева, фотографії та вкладення зберігаються в одному архіві.

## Start with a tree

1. Choose **Try an example** to explore the fictional Kovalenko family. Select Українська on the welcome screen for the Ukrainian example. Other interface languages use the English example. You can also create a tree, open a file or drop it on the welcome screen.
2. Select a card to edit the profile and highlight the connecting lines and cards for every recorded generation of direct ancestors and descendants. Only the relatives shown in the current chart are highlighted. Choose **Whole tree** to follow both directions without a generation limit. Select a different card to move the highlight, or click the empty canvas to clear it. Use the pencil for personal details, the camera for photographs and the plus button to add relatives. Use the **Family** tab to manage relationships and **Records** to attach documents or inspect imported records.
3. Choose **Add father** or **Add mother** on a vertical card chart. Create a person or search for an **Existing person**. Review the list of affected siblings before confirming. Multiple families and unresolved references can make the correct role ambiguous. Check the **Family** tab before changing these links.
4. Use the tree selector beside the tree name to switch trees or create another. Importing GEDCOM while an archive is open adds a tree. **Merge with another tree** offers a match preview and lets you choose which incoming tree to merge.
5. Press **Save** or **Ctrl+S** and verify your saved copy before closing or refreshing. Use **Save as** for a separate backup.

Family Tree starts in **English** regardless of your browser language. Choose English, Українська, Русский or Oʻzbekcha on the welcome screen or in **Settings**. When browser storage is available, the app remembers your choice on this device. A language specified in an example link applies only to that visit. Switching languages leaves your records unchanged. Add an alternate name in the profile to choose how a person appears in another language. Check suggested spellings against your records before saving.

## Find a tool

| View | What you can do |
| --- | --- |
| Tree | Choose from ten chart types, including close family, all branches, ancestor and descendant charts, fan, butterfly, circle and illustrated trees. Zoom, pan, change generations, rotate supported layouts, color by lineage or surname and use the minimap. |
| People | Search by name, ID, date or place. Sort and filter people, edit multilingual names, dates, places, contacts, notes, life events and family links, including adoptive and foster relationships. |
| Timeline | Explore lifespans, events and historical context. Filter to a direct line. |
| Calendar | See birthdays, anniversaries and reminders. Export recurring events as an iCalendar file. |
| Sources | Find imported source records and open the people connected to their citations. |
| Media | Browse portraits and attachments. Download original files. In a profile, add pictures, edit captions, crop the avatar or choose a main portrait. |
| Reports | Find a relationship, check data, merge trees, see statistics, make a family book or print a chart as a poster or PDF. |

## Navigate and resume

**Home** and the Family Tree logo take you to the start page. **Resume** returns to the open archive, including unsaved edits. Close the archive before opening a different one. **Exit example** leaves the untouched example immediately. Once you edit it, you get the usual save options.

**Whole tree** opens first and fits everyone on the canvas. It arranges partners side by side and keeps the nearest two generations of ancestors near the focused person. A single click opens a profile and highlights its direct line. The cards and connections keep their positions as you switch profiles. Double-click to center the chart on a different branch. Use **Fit to screen** to see the entire current chart with the selection intact. For large trees, zoom in or search to read individual cards. Choose **Show whole tree** beside the zoom controls to close the profile and return to the overview.

**Back** and **Forward** follow the same history as the browser. Use them to revisit pages, profiles and focused people with their previous view, filters, scroll position and chart zoom. You can also choose **Center chart** from a person’s card menu. The crosshair returns to the starting person. Undo and redo apply to edits only.

Every section has its own address, such as `#/people`, `#/timeline` or `#/settings`. Profile bookmarks use random record IDs. A bookmark contains no archive, so after a refresh, reopen the same saved file to return to a person. Importing the original GEDCOM again creates new IDs. Treat bookmarks as private because they can identify records to someone with the matching archive.

Detailed navigation for the most recent 100 visits lives in the tab's memory. Closing an archive clears that cache. Switching trees retires the previous tree's visits. Browser history can still contain section addresses and random IDs. Always save before reloading or leaving the app.

Right-click or long-press a card for person actions, including merging duplicate people and exporting a branch. Press **?** for keyboard help. Use **/** to focus search in a searchable view.

## Choose a file

| Action | Result |
| --- | --- |
| Save or Save as | A `.familytree` archive of all trees, linked original photos, attachments and imported records. |
| Save standalone HTML | A private HTML file containing the application and the whole archive. Save another copy after editing. |
| Export to GEDCOM | An exchange file for the active tree, with options for GEDCOM 5.5.1 or 7.0, living people and bundled photos. Import supports `.ged`, `.gedcom`, GEDZIP and ZIP packages containing GEDCOM. |
| Save branch | A separate, unencrypted archive or GEDCOM file for the selected branch. A branch archive includes the selected people’s photos and omits imported records, source collections and attachments. |

The browser may offer a file picker and direct writing. With a writable file, **More → Enable file autosave** turns on automatic saving. Otherwise each save starts a download. Check the browser’s download list for the latest file. Keep an independent backup outside the project folder.

The native archive uses a versioned ZIP container with a `manifest.json` index, one JSON document per tree, and separate original media and attachments. It retains imported GEDCOM records for reference. Edited fields drive the charts and exports. GEDZIP import keeps linked documents as profile attachments and reports missing files. GEDCOM exchange can omit application-specific details and attachments.

## Privacy and recovery

- The application runs locally without a service account, analytics or a network backend. Only the empty application belongs in the repository or on a website.
- **More → File password** protects subsequent native saves and standalone exports. Save after setting the password. A forgotten password cannot be recovered. Previous copies, branches, GEDCOM, calendar and printed exports are separate files.
- **More → Browser recovery** is optional. When you continue from a browser copy, the next save asks for a destination or starts a download. If recovery fails, save to a file before closing. It keeps a working copy and up to ten snapshots on this device. The browser may clear them. Tree names, counts and dates can remain visible. Earlier snapshots retain the protection they had when created. Remove saved browser copies on the welcome screen.
- Review files before sharing. Photographs retain original metadata, including possible location information. Imported records can contain earlier values, contact details and information about other people. The living-person option for GEDCOM uses a neutral filename and retains surnames and relationships. When living people are hidden, shared source records and links to them are omitted. Free text can also identify people.

## Development

Use Node.js 22.18 or later and npm. Install Chromium for the automated browser tests.

```sh
npm ci
npx playwright install chromium --only-shell
npm run verify
npm run benchmark
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Serve the development build with React Strict Mode at http://127.0.0.1:4173. Refresh manually after editing. |
| `npm run build` | Check TypeScript and create the identical `dist/FamilyTree.html` and repository download. |
| `npm run verify` | Run React lint checks, strict TypeScript checks, a production build, unit tests, offline browser tests and the development diagnostics check. |
| `npm run benchmark` | Measure full-tree switches on synthetic trees up to 10,000 people. |

The benchmark reports the median of seven trials following two warm-ups. It includes layout, creation of visible elements and forced style calculation. It excludes screen painting, photo decoding and archive loading. Timing depends on hardware.

### Project structure

- `src/main.ts` mounts one React root. `src/app/state/pages.ts` connects the React Router hash routes to the active archive and per-visit UI state. The React components in `src/app/ui` present the same active tree across views.
- `src/app/model` contains genealogy rules, queries, merges and the archive model. `src/app/state` manages immutable revisions, shared undo and redo, selection and saves. Media bytes are referenced by ID outside the edit history.
- `src/app/layout` and `src/visualization` compute chart geometry. `src/app/gedcom` handles genealogy exchange.
- `src/formats` packages and validates the archive in an embedded worker. `src/app/file` handles file access, password protection, images and standalone export. `src/app/storage` manages opt-in recovery.
- `src/app/i18n` contains the interface dictionaries. `scripts/build.mjs` bundles the application, worker, styles and license notices and checks for an empty data slot.

## Releases

Update the version in the package manifest and lockfile, rebuild, and commit the tested application with the sources. Push an annotated Git tag matching the version, such as `v2.0.1`. Write the release notes in the tag annotation. After verification, the tag workflow publishes the tracked `FamilyTree.html` file from that commit as the only application asset. GitHub also provides source code archives. Ordinary branches and pull requests only run verification.

After a successful release, the workflow downloads the latest `FamilyTree.html` asset and checks that it matches the verified application byte for byte. Only this file is deployed to GitHub Pages as `index.html`. The `github-pages` deployment environment allows the `main` branch and `v*` tags. To republish without creating another release, run **Verify offline editor** on `main` with **Republish the latest release to GitHub Pages from main** selected. The same file comparison applies.

Before switching to a new version, save changes from the open tab and keep a separate backup. Check the release notes for archive format changes.

## Acknowledgments

Family Tree adapts chart layouts, interface components, translations, reports, synthetic examples and tests from the MIT-licensed [KinMap project at revision b14df17](https://github.com/dark-knight-soul/KinMap/tree/b14df17fb38e4853f78ff1c5647e01fe62df373f). See the [KinMap license](./licenses/KinMap.LICENSE.txt). The generated HTML includes third-party notices.
