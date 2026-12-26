# PR Trigger Matrix

**Will a required check even have a chance to run?** Check possible pull-request and merge-queue scenarios against explicitly declared GitHub Actions workflow triggers before changing branch rules.

**[Try the live interactive demo](https://abhijeetagawane.github.io/pr-trigger-matrix/)** · [Download the standalone demo](index.html) and open it locally. No build tool, account, server, packages or network access are needed for the downloaded file.

![Actual offline demo showing the four synthetic scenarios and selected trigger explanation](docs/demo.png)

## Why

The [GitHub documentation](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks) notes that a skipped workflow may leave a required status pending, and merge queues need a separate `merge_group` trigger. [Community discussion #49124](https://github.com/orgs/community/discussions/49124) shows developers encountering that behavior.

This tool is a narrow preflight, not a workflow linter or a post-failure GitHub API inspector. For real workflow syntax verification use [actionlint](https://github.com/rhysd/actionlint). For live PR diagnosis, [gh-pr-check-explainer](https://github.com/builtbysharath/gh-pr-check-explainer) is a separate tool. PR Trigger Matrix takes hypothetical scenarios and **user-supplied check-provider mappings**, before a PR or ruleset exists.

## Quickstart

1. Open `index.html` directly in your browser.
2. Edit the synthetic normalized JSON to reflect candidate workflow filters and check names.
3. Add or change PR paths, base branches, event types and activity types.
4. Run, select a matrix cell for its reasoning, and export the local results.

CLI (Node 18+; no third-party JavaScript runtime dependencies):

```sh
node cli.cjs --demo
node cli.cjs example.json > results.json
```

Exit 0 means analysis completed, **not** that every check passes or is eligible. Exit 2 means the input was unreadable or invalid. Outputs include the same results as the browser.

## Example matrix

| Scenario | Build | Lint | Review |
| --- | --- | --- | --- |
| Code PR → main | Eligible | Eligible | Unknown |
| Docs-only PR → main | Missed | Eligible | Unknown |
| Code PR → release | Missed | Eligible | Unknown |
| Merge queue → main | Missed | Eligible | Unknown |

Synthetic demo: Build only listens for PRs to main with matching source changes; Lint has both events; Review has unverified job gates. This example does not prove any check is actually required, reported or passing.

## Input schema 1

The file is **normalized JSON**, not YAML. Read your real workflow and translate its relevant event declarations. The tool does not silently parse, normalize, execute or fetch workflow files.

```json
{
  "schema": 1,
  "workflows": [{
    "id": ".github/workflows/build.yml",
    "jobGate": "unconditional-static",
    "events": {"pull_request": {"branches": ["main"], "paths": ["src/**"]}}
  }],
  "checks": [{"name": "Build", "workflows": [".github/workflows/build.yml"]}],
  "scenarios": [{
    "name": "Docs PR",
    "event": "pull_request",
    "activity": "opened",
    "baseBranch": "main",
    "changedPaths": ["docs/readme.md"],
    "pathsComplete": true,
    "commitSkip": false
  }]
}
```

- Workflow mapping is explicit; a file ID is a string, not permission to read anything. Check names and workflow IDs must be distinct within each array. A check can declare multiple workflow providers, but competing potential providers yield unknown.
- Events contain objects (use `{}` for no filters): `pull_request` and `merge_group`. Filters are `branches`, `branches-ignore`, `types`, and for PR only `paths` or `paths-ignore`.
- `jobGate` is a manual assertion. Choose `unconditional-static` only after checking exact job/check mapping, no matrix or gate conditions, dependencies, reusable workflow ambiguity or dynamic name. If not sure, use `dynamic-or-unverified`. Even static jobs may be canceled, fail, or never execute.
- PR activity defaults are opened, synchronize and reopened. Merge-group default checks_requested. Enter the hypothetical activity explicitly. `baseBranch` is target branch, not head ref.
- `changedPaths` must be the actual hypothetical diff path list relative to the repository root, not a git pathspec. `pathsComplete` must be true to analyze path filters. At or above 300 paths, results are unknown. Set false/null when GitHub diff data may be incomplete.
- `commitSkip` is a caller-declared *applicable* skip directive on a PR; true, false, or null for unknown. It is not inferred from commit text. It is ignored for merge_group.
- Up to 25 workflows, 25 checks, 25 scenarios, 100 patterns per filter, 200 KB JSON. Only ASCII names/paths in a narrow grammar are evaluated; unusual names become unknown where relevant.

## Result meanings

- **Eligible:** one declared provider has matching modeled trigger filters, and the mapping/job gate was declared unconditional and static. **Never** a check pass.
- **Missed:** every declared provider misses the modeled trigger. A required check may remain unreported. A provider not present in your mapping could change this.
- **Unknown:** unsupported, invalid, missing, conditional, dynamic or ambiguous inputs. No positive claim is made.

## Limitations

Supports literals, single-segment `*`, stand-alone `**`, and terminal `/**`. Ordered negated patterns in positive lists are handled, including later re-inclusion. Other forms including middle globstar, character classes, quantifiers and escapes return unknown. Paths and branches must be supplied; a 300-file result or unknown-completeness path list returns unknown whenever path filtering matters. No live diff, 1,000-commit threshold simulation, GitHub timeout behavior, default-branch workflow existence, fork approvals, merge conflicts, event suppression by other workflows, check API matching, skipped job conclusions, conditional expressions or branch rules evaluation. Do not infer any actual branch protection state, skip safety, merge permission or release readiness.

See authoritative [workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax), [event triggering](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow) and [required status checks](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks). Keep existing required checks until you independently validate the real configuration.

## Privacy and development

Files are not uploaded. No external requests or telemetry, no access to GitHub, no commands derived from input, no data persisted. The browser uses a restrictive CSP; values render as text, not as HTML. Results can disclose paths/check names supplied by the user: inspect them before sharing.

The engine is shared by standalone HTML and CLI. Edit `engine.js` and `template.html`, regenerate `index.html`:

```sh
node build.cjs
node --test engine.test.cjs
node cli.cjs example.json
```

Browser smoke test (Python Playwright, Chromium preinstalled; default Chromium executable path /usr/bin/chromium, override via CHROMIUM; use PLAYWRIGHT_BROWSERS_PATH plus CHROMIUM=managed for Playwright-managed browser):

```sh
python browser-test.py
```

Contributions: reproduce with synthetic data only, clearly mark unsupported GitHub behavior, add fixture regression tests, and disclose meaningful AI assistance. Report errors with normalized synthetic examples, not private workflow contents.

## License

MIT; no affiliation with GitHub.

### Host the demo on GitHub Pages

The standalone site is the committed `index.html`. To publish on a public repository, choose **Settings → Pages → Build and deployment → Deploy from a branch**, then select `main` and `/(root)`. The included `.nojekyll` disables Jekyll processing. Once the Pages deployment succeeds, verify the actual URL and matrix interactions before linking it in this README. The hosted version initially loads HTML from GitHub Pages; after it loads, its UI runs entirely in the browser and sends no input back.
