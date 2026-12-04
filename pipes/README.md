# Raas Prop Builder

The app runs in the browser at `/pipes/`. It uses local storage and versioned JSON files. The bundled project is a demonstration with its own stock. Stock files imported into the browser stay in that browser unless the user exports and shares them.

```sh
npm ci --prefix pipes
npm run dev --prefix pipes
npm test --prefix pipes
npm run build --prefix pipes
```

The model uses millimeters internally and X width, Y depth, Z height. A connector socket stores its outward direction, distance from its body origin to the mouth, insertion depth, and compatible nominal sizes. A pipe runs between seated endpoints. Manual drafts can contain failed or unresolved geometry. The inventory reserves only the active assigned version and accounts for simultaneous occupancy by default.

- `geometry.ts` and `screen.ts` resolve socket geometry and report modeled failures and unknowns.
- `inventory.ts` accounts for material reservations and searches cut plans independently of physical confirmation.
- `optimizer.ts` searches stock-backed rear-support templates and ranks candidates by explicit objectives. `solver.worker.ts` runs the search outside the UI thread.
- `layout.ts` projects individual components onto the staging area. Uses convex component projections, approximate manual cardboard thickness when omitted, a bounded packing search, and estimated occupied union area.
- `storage.ts` validates workspace files and handles CSV and project export.

The solver searches a finite template set, including T supports and open, rectangular, and stacked rear frames. It does not infer dimensions or strength from photos. Static tipping moments require entered assembled mass, center of mass, and floor geometry. Tape strength, impact, friction, cardboard stiffness, and movement require physical inspection and testing before using a scenic prop.
