# Contributing to Allen Institute for Cell Science Open Source

Thank you for your interest in contributing to this Allen Institute for Cell Science open source project! This document is
a set of guidelines to help you contribute to this project.

## Code of Conduct

By participating in this project, you are expected to uphold our [Code of
Conduct][code_of_conduct].

[code_of_conduct]: CODE_OF_CONDUCT.md

## Project Documentation

The `README` in the root of the repository should contain or link to
project documentation. If you cannot find the documentation you're
looking for, please file a GitHub issue with details of what
you'd like to see documented.

___

## How to Contribute

1. Fork the repo on GitHub.
2. Create a branch and make your edits on your branch, pushing back to your fork.
3. Make sure `pnpm typeCheck`, `pnpm test` and `pnpm lint` all exit without errors (`pnpm all-checks` runs all three). Add tests and documentation as needed.
4. Submit a pull request back to main via GitHub using template, include screen shots for visual changes. 

___

## Publishing

1. On an up to date `main`, make a new version: `pnpm release [patch/minor/major]`. This bumps the version in `packages/viewer/package.json`, updates `CHANGELOG.md`, and creates a commit and a tag, e.g., `v2.7.1`. It does not push anything.
2. Push the version commit: `git push origin main`
3. Push the new tag: `git push origin [NEW_TAG]` -- e.g. `git push origin v2.7.1`. Pushing the tag triggers the publish to npm.
4. Write up [release notes](https://github.com/simularium/simularium-viewer/releases).
    - Select the tag
    - Click "generate release notes" 
    - Use this template to summarize changes (delete any categories that aren't relevant). `## Pull requests included in this release` should be above the auto generated content: 
```Markdown
## What's Changed

### **🎉 New features**   
    -
### **🐞 Bug Fixes**
    - 
### **⛏ Maintenance** 
    -
## Pull requests included in this release
```
___

## Questions or Thoughts?

Talk to us on [one of our community forums][community].

[community]: https://forum.allencell.org/
