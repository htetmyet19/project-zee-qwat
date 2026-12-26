# How we work with Git

Repository owner and Git lead: **Htet Myet**. Ask in the team chat if anything here is unclear. Don't guess with Git commands.

## The rules

1. **Nobody pushes directly to `main`.** GitHub blocks it. `main` must always work.
2. **One branch per task**, created from the latest `main`.
3. **Every change goes through a pull request (PR)** and needs **1 approval** from another teammate.
4. **Keep PRs small**: one feature or fix, ideally merged within 1–3 days. Big PRs get slow reviews and conflicts.
5. **Never commit secrets**: `.env`, passwords, API keys, or the planning PDFs. Use `.env.example` for placeholders.

## Branch names

```
<module>/<short-description>
```

| Prefix | Use for |
|---|---|
| `admin/`, `faculty/`, `students/`, `finance/`, `parents/` | Work inside your module |
| `core/` | Shared code: auth, users, schools, layout components, theme |
| `fix/` | Bug fixes |
| `docs/` | Documentation only |

Examples: `admin/user-management`, `faculty/attendance-form`, `core/login-page`, `fix/fee-total-rounding`.

## Daily workflow

```bash
# 1. Start from the latest main
git checkout main
git pull

# 2. Create your branch
git checkout -b faculty/attendance-form

# 3. Work and commit often
git add <files>
git commit -m "faculty: add attendance form for a class and date"

# 4. Push and open a pull request
git push -u origin faculty/attendance-form
gh pr create --fill        # or open the PR on github.com

# 5. After it is merged: go back to main and start the next task
git checkout main
git pull
git branch -d faculty/attendance-form
```

## When `main` has moved on while you work

```bash
git checkout faculty/attendance-form
git pull origin main       # bring the latest main into your branch
# fix any conflicts, then:
git add <fixed files>
git commit
git push
```

Fix conflicts **on your branch**, never on `main`. If a conflict is in someone else's module, ask them before choosing.

## Commit messages

```
<module>: <what changed, in the present tense>
```

Good: `finance: calculate outstanding fees per student`
Bad: `update`, `fix`, `asdf`, `final final v2`

## Pull requests

- Fill in the PR template: what changed, how you tested it, screenshots for UI changes.
- Request a review from the module owner if you touched their folder (GitHub does this automatically through `CODEOWNERS`).
- Reply to every review comment. All conversations must be resolved before merging.
- We use **squash merge**: your branch becomes one clean commit on `main`, and the branch is deleted automatically.

## Reviewing someone else's PR

Check that:
- it does what the PR description says
- it doesn't break another module or change shared code without discussion
- there are no secrets, debug prints or commented-out blocks
- it follows the theme (no new colours; use the tokens in `frontend/styles/theme.css`)

Approve when it's good. Use "Request changes" with a clear reason when it isn't.

## Shared code needs extra care

Changes to these affect everyone. Discuss them with the team first and get the Git lead's review:

- `backend/apps/accounts`, `schools`, `audit`, `backend/config/`
- `frontend/components/`, `frontend/styles/`
- database models used by more than one module
- `.github/`, `CONTRIBUTING.md`, `.gitignore`
