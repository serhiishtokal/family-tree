# Family Tree

A family tree editor that runs offline in a single HTML file. Create a tree, link relatives, browse generations, and keep photos and documents with the people they describe.

## Getting started

1. Open [FamilyTree.html](./FamilyTree.html) on GitHub and choose **Download raw file**.
2. Open the downloaded file in your browser. No installation or server is required.
3. Choose **Create a tree**, **Open archive** for a `.familytree` file, or **Import GEDCOM** for a UTF-8 genealogy file.
4. Choose **Export archive** after editing. Next time, open the latest downloaded archive.

The app starts empty. Changes stay in the current tab until you export a copy.

## Working with a tree

- Select a person to see their facts, family, and records. Double-click to focus on their branch.
- Search by name, ID, year, or place. Switch to **Entire tree** to explore all branches.
- Choose **Add relative** to connect a new or existing person.
- Under **Records**, choose **Attach files** to add documents or albums. Attached ZIP files stay intact.
- Use the tree name menu to create or switch between trees.

## Saving and sharing

| Option | Contents |
| --- | --- |
| **Export archive** | All trees, original photos, and attachments in one `.familytree` file. |
| **File → Save standalone HTML** | The app and all open trees, photos, and attachments together in one HTML file. |
| **File → Export this tree** | The current tree in GEDCOM format with photo references. |

The archive is a ZIP container. Its `manifest.json` index connects GEDCOM files in `trees/` with the original images in `photos/` and personal files in `attachments/`. Earlier `.family.zip` archives are supported.

**Keep personal exports outside the repository.** Archives and standalone copies contain readable personal information. Anyone with a copy can access the contents. The HTML app included in this repository contains no personal records.

## Development

Edit the files under `Source/` and run these commands from the repository root with Node.js 22 or later.

```sh
node Source/build.cjs
node Source/test.cjs
```

The build produces the data-free `FamilyTree.html` file. The tests verify that it matches the source, has an empty data slot, and can round-trip a synthetic archive. No package installation is needed.

The bundled JSZip and pako license notices are in [Source/vendor](./Source/vendor).
