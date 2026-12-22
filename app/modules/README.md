# Modules

Each folder here is a **deep module**: a lot of behaviour behind a small interface.

```
app/modules/
  <name>/
    index.ts        ← entry point (public). Import this from outside.
    client.ts       ← another entry point, if the module needs one.
    lib/            ← implementation: private, free to import within the module.
    tests/          ← tests and fixtures: private to the module's own tests.
```

## The four rules

- **Import through entry points.** Code outside a module imports only its root files (`index.ts`, `client.ts`, …), never anything in `lib/` or `tests/`.
- **Free inside a module.** Files in one module import each other as they like.
- **Tests go through entry points too.** A module's tests import its entry points, never its own `lib/`.
- **No cycles.** Modules and their files may not depend on each other in a loop.

## Prefer several small entry points to a barrel

Don't re-export a whole subtree through one `index.ts`. Expose a few small entry points, each about one job, and keep the implementation in `lib/`.

## Checking

Run `npm run lint:boundaries`. It fails on any rule above. Start with `app/modules/example/`, a copy-me template you can copy or delete.
