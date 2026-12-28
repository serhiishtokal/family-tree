# Family Tree

An offline family archive and genealogy editor in one HTML file. The application opens empty and runs locally in a modern browser. It includes a fictional family for trying the Studio tools.

[Open Family Tree in your browser](https://serhiishtokal.github.io/family-tree/) or [download FamilyTree.html](https://github.com/serhiishtokal/family-tree/releases/latest/download/FamilyTree.html) for offline use. Both open the same empty application. Your browser reads your archive locally. Use **Export archive** to save changes before refreshing or closing the tab. [Release history](https://github.com/serhiishtokal/family-tree/releases) includes earlier versions.

Choose **English** or **Українська** on the welcome screen or use the language selector in the top bar. Studio has the same choices under **Settings**. The app detects the browser language on first use and remembers your selection where browser storage is available. Switching languages leaves the original names, notes and records unchanged.

**Українською** — [відкрийте програму в браузері](https://serhiishtokal.github.io/family-tree/) або [завантажте HTML-файл](https://github.com/serhiishtokal/family-tree/releases/latest/download/FamilyTree.html) для роботи без інтернету. Виберіть «Українська». Створіть дерево або відкрийте файл з розширенням `.familytree`. Щоб зберегти зміни, натисніть «Експортувати архів».

## Your first tree

1. Choose **Open archive** to open a `.familytree` file or an earlier `.family.zip` backup. You can also create a tree or import a UTF-8 GEDCOM file.
2. Select a person to edit their facts, link relatives or attach files under **Records**. The tree menu switches between trees. Search by name, ID, year or place.
3. Choose **Studio** to explore the active tree, make a book or use the other tools below. On a small screen, use **File → Open Studio**.
4. In Studio, choose **Archive → Apply to archive** to bring edits back. On mobile, use the back arrow. If a change would leave an attachment without its owner, the application adds the result as another tree and keeps the original.
5. Choose **Export archive** in the archive editor and check the download. Reopen this latest file the next time you work.

## Add relatives on the tree

Choose **Add father** or **Add mother** above a card, then create a new person or choose **Existing person**. If siblings share a family, check the list of other children before saving. For half-siblings, check the selected family first. The **+** below a card or right-click menu also offers partner, child and sibling actions. The pencil edits that person and the camera adds a portrait.

Zoom in if the controls are hidden. For multiple parent families, use **Add relative** in the profile and select a family. Missing or unresolved GEDCOM links can prevent adding a parent until the original references are checked. Studio offers parent buttons on vertical card charts and a right-click or long-press menu. Select a person in Studio to edit details or manage photos.

## Studio

Open Studio from the welcome screen for a new tree, a fictional example, a saved Studio file or advanced GEDCOM import. From an open archive, Studio works on the active tree. Use the chart selector, the view tabs, the relationship tool and the **More** menu.

| Area | Features |
| --- | --- |
| Charts | Family, ancestors, descendants, butterfly, fan, descendants circle, illustrated tree and whole tree. Rotate supported charts, color by sex, lineage or surname, change generations and use the minimap. |
| Research | Relationship finder with path highlighting, duplicate detection and merging, tree merging, consistency checks, statistics and branch export. |
| Records | Names in multiple languages, life events, approximate dates, photo cropping, adoption and foster links. |
| Reports | Family book, ancestor and descendant numbering, name index, family timeline, historical events, calendar and recurring iCalendar export. |
| Printing | Book and chart printing, tiled A4/A3 posters, single large sheets and PDF through the browser print dialog. |
| Preferences | English and Ukrainian in both editors. Studio also offers Russian, Uzbek, five themes and system appearance. |
| Exchange | Studio supports GEDCOM 5.5.1 and 7.0, text encodings including Windows-1251 and ANSEL, and ZIP/GDZ photo packages. |

## Which file should I keep?

| Action | What you get |
| --- | --- |
| **Export archive** or Ctrl+S in the archive editor | A `.familytree` backup of **all trees**, original archive photos and attached files. |
| **File → Save standalone HTML** | The application plus the complete archive. Treat this as a private file. |
| **Save .kinmap** or Ctrl+S in Studio | A compatible single-tree Studio file with compressed photographs. Archive attachments and full-resolution originals stay in the archive. |
| **Export this tree** in the archive editor | The active GEDCOM file with its original references. Media files are separate. |
| **Export to GEDCOM** in Studio | A genealogy exchange file with options for hiding living people and including processed photos. Review before sharing. |

The archive format uses a versioned ZIP container with a `manifest.json` index, GEDCOM records in `trees/`, images in `photos/` and binary attachments in `attachments/`. An attached ZIP stays intact. The optional password wraps the complete archive. The same password applies to standalone HTML exports. Older versions can read unprotected version 1 archives.

The archive is the master copy. Studio uses a separate model. The adapter compares edited fields with a baseline and keeps unchanged original records and media links. Checks, display settings and working history can depend on the editor. Keep the original file, especially when importing or merging third-party trees.

## Privacy and recovery

- The application has no analytics or network backend. Keep backups outside the repository. Any person who can read an unprotected archive or standalone copy can access its contents.
- **File → Archive password** protects subsequent archive and standalone exports. A Studio file has its own password setting. Earlier files, GEDCOM, calendar and printed exports stay unchanged. Lost passwords cannot be recovered.
- The archive editor keeps edits in the tab until export. When opening a tree from the archive, Studio recovery copies are opt-in. Studio started independently keeps local working copies and up to ten snapshots per tree where browser storage is available. You can remove these from the Studio start screen. Tree names and basic recovery metadata can remain visible even for password-protected copies.
- Browsers may clear local storage. Direct saving in Studio depends on file access support and permission. Other browsers download a new file. Export and verify a separate backup regularly.
- Original photographs and attachments can contain metadata. Studio creates resized photo copies for its own file. Review any files you share.

## Development

Use Node.js 22.18 or later and npm. Install Chromium for the automated browser tests.

```sh
npm ci
npx playwright install chromium --only-shell
npm run verify
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Serve only the rebuilt application at http://127.0.0.1:4173. Refresh manually to avoid losing edits. |
| `npm run build` | Type-check the project and create `dist/FamilyTree.html` plus the identical repository download. |
| `npm test` | Build and run the Vitest suites. |
| `npm run test:browser` | Test the built HTML directly from disk in offline Chromium. |
| `npm run benchmark` | Time switching to the archive editor’s full-tree view on synthetic trees up to 10,000 people. |

The benchmark reports the median of seven trials following two warm-ups. It includes layout, DOM creation and forced style calculation. It excludes screen painting, photo decoding and archive loading. Timing depends on hardware. The test checks that the full tree is available while limiting full profile cards to a buffered viewport.

The build bundles strict TypeScript and CSS with esbuild, embeds a dedicated archive worker and checks the empty data slot. GitHub Actions verifies the download against the source, runs the test suites and benchmark, and attaches only the data-free HTML.

| Directory | Responsibility |
| --- | --- |
| `src/core` | GEDCOM records, relationship indexes, editing and undo |
| `src/formats` | Archive validation, worker and codecs |
| `src/visualization`, `src/media`, `src/ui` | Archive layout, virtualized cards, previews and editor |
| `src/integration` | Studio lifecycle, archive transfer and record reconciliation |
| `src/studio` | TypeScript and React chart, editing, import, print, recovery and report tools |
| `tests`, `benchmarks` | Offline acceptance checks and synthetic workloads |

## Releases

Update the version in the package manifest and lockfile, rebuild, and commit the tested application with the sources. Push an annotated Git tag matching the version, such as `v1.1.0`. Write the release notes in the tag annotation. After verification, the tag workflow publishes the tracked `FamilyTree.html` file from that commit as the only application asset. GitHub also provides source code archives. Ordinary branches and pull requests only run verification.

After a successful release, the workflow downloads the latest `FamilyTree.html` asset and checks that it matches the verified application byte for byte. Only this file is deployed to GitHub Pages as `index.html`. The `github-pages` deployment environment allows the `main` branch and `v*` tags. To republish without creating another release, run **Verify offline editor** on `main` with **Republish the latest release to GitHub Pages from main** selected. The same file comparison applies.

Before switching to a new version, export any changes from the open tab. Open the new application and load your latest archive. Keep a separate copy of the previous backup.

## Acknowledgments

Studio adapts the MIT-licensed [KinMap project at revision b14df17](https://github.com/dark-knight-soul/KinMap/tree/b14df17fb38e4853f78ff1c5647e01fe62df373f), including its TypeScript modules, React components, styles, translations, fictional demo and tests. The integration uses a dedicated storage namespace, separate archive and Studio save actions, an adapter for preserving archive data and our single-file build. See the [KinMap license](./licenses/KinMap.LICENSE.txt). Third-party notices are included in the generated HTML.
