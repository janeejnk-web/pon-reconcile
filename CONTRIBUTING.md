# Contributing to PON Reconcile

An example that exposes a missed move or a bad match is as useful as a patch.

- [Report a comparison problem](https://github.com/janeejnk-web/pon-reconcile/issues/new?template=comparison-problem.yml) with a small, fictional pair of inputs.
- [Describe a field test](https://github.com/janeejnk-web/pon-reconcile/issues/new?template=field-feedback.yml) to suggest a workflow improvement.

Issues and pull requests are public. Never paste actual inventories, company or customer information, equipment identifiers, credentials, or private configuration. Remove sensitive information from command output and images. If a problem involves a private system, reproduce it with invented values first.

## Contribute a small example

[Fork this repository](https://github.com/janeejnk-web/pon-reconcile/fork) and follow the [sample pair guide](examples/community/README.md). A useful first case might be a duplicate serial in one export and a blank slot in another. Build the files from scratch using invented data. Run `node --test test/community.test.js` and open a pull request explaining which assumption the case tests. No JavaScript changes are necessary.

If you cannot reproduce the issue with fictional rows, describe the workflow in words in the [feedback form](https://github.com/janeejnk-web/pon-reconcile/issues/new?template=field-feedback.yml). Include the one step that made you pause.

## Reproduce a problem

1. Reduce each input to its header and a few rows. Change all identifying values, preserving only the formatting that triggers the problem.
2. Check whether the browser and CLI give the same result with the same column mapping.
3. Record the expected status, observed status and release version. A label change alone can look like a move.

## Prepare a change

Use Node.js 20 or newer. No package installation is necessary. Create a branch from the latest main branch in your fork. Add a regression test using the built-in Node test runner. Then run these checks from the root directory.

```sh
node --test
node scripts/build.js
node src/cli.js examples/sites-before.csv examples/sites-after.csv --format summary
```

The multi-site example should show three groups, one move, one unchanged serial and one match without comparable locations. Open both `index.html` and `dist/pon-reconcile.html` locally. Check the examples, paste input, clear the comparison and repeat it on a small screen. Verify that files are processed without sending their contents to a server. The detailed CSV should follow filters while the summary should always cover all groups and contain no identifiers.

Keep parsing and matching logic shared between browser and CLI. Preserve exact serial matching and source row numbers. Keep new inputs fictional and new assets local. Do not commit generated builds or downloaded reports.

Describe the user-visible change and checks in your pull request. Contributions are published under the [MIT license](LICENSE).
