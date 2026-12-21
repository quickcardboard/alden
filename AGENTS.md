# Instructions for AI coding assistants

Read `DEVELOPMENT.md` before changing anything. In short:

* Edit `src/`, never `www/` (generated). `npm test` builds and tests.
* One concern per commit. Every bug fix comes with a test in `tests/` that
  fails without the fix. Run `npm test` and read its result before committing.
* Never fall back to defaults and save over data you couldn't read; never drop
  entry fields you don't recognise.
* Escape everything you render (`escapeHTML`, `jsArg`).
* Back / tap-outside saves text; only Cancel discards.
* Use the shared components in `src/styles/07-components.css` and theme
  variables, not new one-off styles or fixed colours.
* Fix what you were asked to fix. Don't rewrite unrelated code in the same
  change.
