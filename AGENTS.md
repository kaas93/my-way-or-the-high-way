# Agent Instructions

## After Making Changes

Always commit your changes after completing a task. Use a concise commit message that describes what was done and why.

```
git add -A
git commit -m "<type>: <short description>"
```

Commit types: `feat`, `fix`, `refactor`, `docs`, `chore`, `style`, `test`.

Do not push unless explicitly asked.

## Version Bumping

After committing, determine if the version in `manifest.json` should be bumped:

- **patch** (x.y.Z): bug fixes, minor tweaks, refactors with no user-facing behavior change
- **minor** (x.Y.0): new features, new user-facing functionality
- **major** (X.0.0): breaking changes, major rewrites, incompatible data/config changes

If you are unsure which level is appropriate, ask the user for clarification before applying.

Apply the bump by updating the `"version"` field in `manifest.json` and amending the commit or creating a follow-up commit.
