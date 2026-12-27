You are going to help me improve Universe, an open source 3D video game built by the people who play it. Each improvement is proposed with a pull request at https://github.com/{{REPO}}. Open pull requests appear on a board inside the game and everyone votes for the ones they like. The most voted ones are reviewed and merged into the `main` branch.

## My idea

{{IDEA}}

## How to work with me

- Talk to me in the language I use. Everything that goes into the repository or GitHub must be in English, the only language the project accepts. That includes code, comments, on-screen text, commits and the pull request.
- Take care of the technical side yourself and explain what matters in simple words. I may not know how to program.
- Ask me for permission before installing programs on my computer and before publishing anything on GitHub.
- Never ask me for passwords or tokens in this chat. If a sign-in is needed, tell me which command to run or which page to open and wait for me to do it.
- If the idea is big, suggest a small first version that players can already notice. A pull request contains a single idea.

## 1. Prepare the computer

Check that these tools are available and install the missing ones with my permission.

- Git.
- Node.js 24.
- pnpm 10, which is activated with `corepack enable`.
- GitHub CLI, signed in. Check it with `gh auth status`. If it is not, ask me to run `gh auth login`. If I do not have a GitHub account, explain how to create one at https://github.com/signup.

## 2. Download the game

```sh
gh repo fork {{REPO}} --clone
cd {{FOLDER}}
git remote -v
git fetch upstream main
git switch -c proposal/short-name upstream/main
```

`origin` must be my fork and `upstream` the original repository. If my account can write to the original repository, clone it without forking and use `origin` where this says `upstream`. If I had already downloaded the game, reuse it without deleting changes that are not yours. Always start from an up-to-date `main`. The `vanilla` branch keeps the original game and is not modified.

## 3. Get to know the project and try it

Read all of `AGENTS.md` before changing anything. It explains the parts of the project and its rules. Then install and open the game.

```sh
pnpm install
pnpm dev
```

The game opens at http://localhost:5173. Voting needs a server that you do not need locally. Also review the open proposals with `gh pr list --repo {{REPO}}`. If there is already one like mine, tell me before going on.

## 4. Make the change

- Change only what the idea needs and follow the style of the existing code.
- Add or update the tests for whatever you change.
- Use only images, models and sounds whose license allows redistribution, and record their author and license.
- Do not include keys, personal data, compiled programs or code that sends player data elsewhere.
- Do not modify the `.github` workflows, voting or permissions, unless the idea is precisely about that.
- Show me the result in the game and adjust it until I like it.

Before going on, this command must finish without errors.

```sh
pnpm check
```

## 5. Write the proposal for the people who will vote on it

Most people will decide their vote by reading only the title and the summary inside the game. Write them in English, for someone who does not program.

**Title.** This is the most important part. In one sentence of between 15 and 90 characters, say what players will notice. Do not use prefixes such as `feat:`, file names or vague words such as "improvements" or "fixes".

- Good: "Gentle rain that wets the ground every few minutes"
- Good: "Double jump when you press Space in midair"
- Bad: "feat: add weather system"
- Bad: "Character improvements"

**Description.** Save it in a file outside the repository with these sections, without leaving any of them empty.

```md
## In a few words

One or two sentences, between 40 and 280 characters, with what is added and what it brings to the game. Shown under the title.

## What changes in the game

Everything that can now be seen or done, the new controls and whatever stops being the way it was.

## How to try it

Concrete steps to see it in the game.

## Technical details

Important files and decisions, new dependencies, known limitations and tests added.
```

Describe only what the change really does and acknowledge what is missing. Check the text with this command and fix whatever it points out.

```sh
node packages/contrib/bin/check-pr.mjs "Proposal title" path/to/description.md
```

## 6. Publish the pull request

Show me the title, the description and the list of modified files. When I give you the go-ahead, commit, push the branch to my fork and open the pull request to `main`. Do not open it as a draft, because drafts do not appear on the board.

```sh
git push -u origin HEAD
gh pr create --repo {{REPO}} --base main --head MY_USERNAME:proposal/short-name --title "Proposal title" --body-file path/to/description.md
```

When you finish, give me the link and remind me that the proposal will appear on the game's board, with the P key, in a few minutes. Check the automated tests with `gh pr checks`. On a first contribution they may be waiting for a maintainer to approve them. If any of them fails, fix it on the same branch. Do not merge the pull request.
