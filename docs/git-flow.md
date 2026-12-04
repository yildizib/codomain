# Git workflow

Codomain tracks work in GitHub issues. `develop` integrates reviewed changes.
`main` holds released code. Changes to either branch go through a pull request.

## Branches

Use a short lowercase slug and end the branch name with the issue number.

| Work | Example branch | Start from | PR target |
| --- | --- | --- | --- |
| Feature | `feature/subdomain-search-123` | `develop` | `develop` |
| Bug fix | `fix/preview-expiry-124` or `bugfix/preview-expiry-124` | `develop` | `develop` |
| Maintenance or documentation | `chore/update-setup-guide-125` | `develop` | `develop` |
| Release preparation | `release/v1.2.0-126` | `develop` | `main` |
| Urgent production fix | `hotfix/restore-live-routing-127` | `main` | `main` |

## From issue to merge

1. Open or select the issue. Record the intended outcome and how to verify it.
2. Fetch the latest base and create the issue branch. For example, run
   `git fetch origin` followed by `git switch -c feature/subdomain-search-123 origin/develop`.
3. Stage only the changes for that issue. Before committing, verify formatting,
   lint, tests and builds across all applicable subprojects. For documentation,
   check the diff and verify changed links.
4. When authorized to commit, use a concise English imperative subject that
   starts with the issue reference, such as `#123: Add subdomain search`.
5. Push the branch and open a PR against the target in the table. Link the
   issue, explain the change and include the verification commands and results.
6. Address review feedback and verify the updated commit. A human approves
   and merges the PR. Squash ordinary feature and fix PRs by default. Confirm
   the issue's acceptance criteria before closing it.

## Releases and hotfixes

For a release, branch from `develop`, update the version and release notes,
and open a PR to `main`. After human approval and merge, tag the released
commit on `main` with an annotated semantic version such as `v1.2.0`.
Push the tag and open a PR from `main` back into `develop`.

For an urgent production fix, branch from `main`, verify the fix and open a
PR to `main`. After merge, tag the patch release and bring the fix back into
`develop` through a PR. Remove the short-lived branch once the change is
present in both long-lived branches.
