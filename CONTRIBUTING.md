# How we work with Git

> Before you start a module, also read **[docs/team-guide.md](docs/team-guide.md)** (theme, layout, languages, security rules and an AI prompt).

Repository owner and Git lead: **Htet Myet**. Ask in the team chat if anything here is unclear. Don't guess with Git commands.

## Branches

| Branch | Owner | Who can push | Purpose |
|---|---|---|---|
| `main` | everyone | **nobody directly**: pull requests only | Working, reviewed code |
| `dev/admin` | Htet Myet | owner | Admin module work |
| `dev/faculty` | Chan Nyein | owner | Faculty module work |
| `dev/students` | Htun Lwin Oo | owner | Students module work |
| `dev/finance` | Sai Leang Han | owner | Finance module work |
| `dev/parents` | Aent Htoo Kae | owner | Parents module work |

**Push only to your own `dev/` branch.** GitHub can't enforce this on a personal repository, so it's a team rule. Developer branches can't be deleted or force-pushed.

## The rules

1. **Never push directly to `main`.** GitHub blocks it.
2. **Work on your own `dev/<module>` branch.** Commit and push there as often as you like.
3. **Get your work into `main` often** through a pull request (PR) with **1 approval**. Do it at least every 2–3 days, or whenever a feature is finished. Don't save everything for the deadline: the longer a branch stays apart from `main`, the harder the merge.
4. **Pull `main` into your branch every day**, so you build on everyone else's latest work.
5. **Never commit secrets**: `.env`, passwords, API keys, or the planning PDFs. Use `.env.example` for placeholders.

## One-time setup

```bash
git config --global pull.rebase false     # "git pull" merges (avoids a confusing error)
git clone https://github.com/htetmyet19/project-zee-qwat.git
cd project-zee-qwat
git checkout dev/faculty                   # use YOUR branch name
```

## Every day

```bash
# 1. Go to your branch and get the latest
git checkout dev/faculty
git pull                      # your branch from GitHub
git pull origin main          # everything others have merged into main

# 2. Work, then commit and push
git add <files>
git commit -m "faculty: add attendance form for a class and date"
git push
```

## Getting your work into `main`

```bash
git pull origin main                                   # update first, fix conflicts on your branch
git push
gh pr create --base main --head dev/faculty --fill     # or use github.com
```

On github.com: **Pull requests → New pull request**, base `main`, compare `dev/faculty`.

- A teammate reviews and approves. Reply to every comment; all conversations must be resolved before merging.
- Merge with **"Create a merge commit"** (the only option enabled).
- Your `dev/` branch stays. Keep working on it, and run `git pull origin main` again after the merge.

## Conflicts

A conflict means you and someone else changed the same lines. Fix it **on your own branch**, never on `main`:

```bash
git pull origin main
# open the files Git lists, choose the right code, remove the <<<<<<< ======= >>>>>>> markers
git add <fixed files>
git commit
git push
```

If the conflict is in someone else's module, ask them before choosing.

## Optional: short task branches

For a bigger task you can branch off your own `dev/` branch, then merge it back into your `dev/` branch when done:

```bash
git checkout dev/faculty
git checkout -b faculty/attendance-report
# ...work...
git checkout dev/faculty
git merge faculty/attendance-report
git push
git branch -d faculty/attendance-report
```

## Commit messages

```
<module>: <what changed, in the present tense>
```

Good: `finance: calculate outstanding fees per student`
Bad: `update`, `fix`, `asdf`, `final final v2`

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
