---
name: where-code-goes
description: Use when adding, organizing, or moving code in the PDV
---

# Where Code Goes

One direction: screen, rule, data.

## Backend (`backend/app/`)

- `routers/` receive and answer. No rules, no maths, no queries beyond calling a service or `da_loja`.
- `services/` decide. One file for each topic. A test talks to the rule through the API.
- `models/` store, one file for each topic. `schemas/` are the shapes that go in and out.
- Every query on a business table starts from `da_loja` or `buscar_da_loja` (`app/deps.py`). The store comes from the logged-in user, never from the request.
- Money is integer cents (`*_centavos`). Quantity is integer thousandths. Never a float.

## Frontend (`frontend/src/`)

- `pages/` show and call. No money maths: totals come from `formato.ts` helpers or from the API.
- `components/` has one component for each component of `DESIGN.md`, with the same name.
- `api/` loads and saves. `formato.ts` formats and reads money and quantities.
- Colors, fonts and sizes come from `styles/theme.css`, generated from `DESIGN.md` by `npm run tema`.

## Always

- Before writing a function, search for it.
- Delete code you replaced.
