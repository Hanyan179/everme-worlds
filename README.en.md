# Everme · A universe of your own

**If you could walk into something you wrote, where would you go first?**

A note can ride on a boat through a wash of ink or glow on the back of a whale. Both places open the same note. Edit it once and you can read the new version from either place.

<p>
  <img src="public/worlds/low-power/look-ink-flight.webp" width="49%" alt="A letter aboard an ink-painted boat" />
  <img src="public/worlds/low-power/look-night-drift.webp" width="49%" alt="Sunlight reaching through an underwater arch" />
</p>

[中文](README.md) · [Local installation](#local-installation) · [Scene authoring](.agents/skills/everme-scenes/SKILL.md) · [Owner tools](packages/mcp-server/MAINTENANCE.md) · [License and credits](NOTICE.md)

Run your own personal site, private workspace and interactive 3D scenes. You decide how to record your life and which parts visitors can see. Your installation starts empty. You can use the editor without a model account.

## Start with a coding assistant

> Clone https://github.com/Hanyan179/everme-worlds into a new folder. Read AGENTS.md and start Everme on this computer. Reuse my installation if it already exists. Verify the home page, admin page and API, then give me the local links. Leave my data untouched.

## Make it yours

Write your first private note in the [library](http://127.0.0.1:14998/admin/resources). Add it to [a scene](http://127.0.0.1:14998/admin/scenes), choose a visual style and follow the object back to the original. You can also organize items by category or tag. To make a new world, tell your coding assistant what you want to see and how you want it to work in your own checkout. Only share what you choose.

Use the private [film board](http://127.0.0.1:14998/admin/scene-films) to plan shots, check that the selected records are current, export subtitles and review a locally edited cut. A review stays private.

The [daily review](http://127.0.0.1:14998/admin/daily) accepts a pasted final. For an explicitly authorized import, put the conversation ID after `/c/` in `EVERME_DAILY_CONVERSATION_ID` in your local `.env` and run `node scripts/local-site.mjs up`. This verifies the declared source. It does not fetch conversation history or schedule jobs.

Connect your recording app's [dedicated export folder](packages/mcp-server/MAINTENANCE.md#自动接收录音) to keep original audio and incoming transcripts together. Your own notes remain separate and private.

## Local installation

Use Node.js 26, npm and Docker with Compose. The first run needs network access to obtain packages and images. This edition was tested on Apple Silicon with Docker Desktop and an AMD64 frontend base image.

```sh
git clone https://github.com/Hanyan179/everme-worlds.git
cd everme-worlds
node scripts/everme.mjs check
node scripts/everme.mjs start
```

Open the [site](http://127.0.0.1:14998/) and [sign in](http://127.0.0.1:14998/admin/dashboard) with the generated owner name and password in your local `.env.backend`. Keep both configuration files private. Back up the database, media volumes and original encryption key together.

After signing in, open [your private world](http://127.0.0.1:14998/?edition=private). Use new volumes for a fresh installation. This release uses its own migration history. Keep the original volumes and configuration for an existing installation and avoid mounting databases from other editions.

## Create a scene

The [scene skill](.agents/skills/everme-scenes/SKILL.md) guides your assistant from source discovery through editing, local testing and the return path. Run `node scripts/everme-scenes.mjs inspect` to locate the registered modules without installing dependencies or connecting an account. Scene code is compiled into the site. Changes to the scene catalog require both frontend and backend builds. Content and ordering can change independently.

After changing the frontend, run `node scripts/local-site.mjs build` and `node scripts/local-site.mjs restart`. Use `node scripts/local-site.mjs up` to rebuild backend changes. The `status` and `stop` commands affect this installation. This package is for local use. Review [the license](LICENSE), third-party notices and your own source distribution before any public deployment.
