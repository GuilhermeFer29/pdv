# How we work here

Follow these steps in order. Don't skip one because the job looks small.
One order is one whole function, the rule and its screen together, in up to 1,000 changed lines.

1. ISOLATE  Run `./factory/new.sh <short-name>`. Work only in that folder. Never edit `construcao` or `main`.
2. BUILD    Do only what the order says. Follow the `where-code-goes` skill and `DESIGN.md`.
3. PROVE    Write a test that fails on `construcao`. Run `./factory/prove.sh <test file>`.
            For a screen, the test also runs the design rules and saves a picture in `docs/telas/`.
4. SHIP     Run `git show construcao:factory/risk.py | python3 -`. Fill in `card.md` and save it as `cards/NN-name.md`.
            An independent reviewer (another model, fresh chat) reads the order and the diff.
            Whatever `risk.py` calls `high` needs 5 out of 5: login, money, orders, sale, kitchen, stock, cash, migrations,
            settings, packages, the design, the factory and changed test lines.
            The rest needs one reading: fix every blocking note, and ask for another only if one was a real defect.
            Optional notes go to `docs/ajustes-finais.md`, to be solved together at the end.
5. MERGE    Merge into `construcao` once the change is proved on its final commit, reviewed, and every
            blocking note is fixed or answered. A `high` risk merges only if its order says it is expected.
            Never merge into `main` and never push: the owner does both.

# Stop and ask me when

- the order is unclear, or you'd need to change a file it doesn't mention
- you've had the same failure twice, or tried three times
- the job touches deploy config, secrets, external integrations, or deleting data
- a money rule (price, total, cash, stock) would change after its order was merged

# Never

- delete or loosen a test to make it pass
- edit anything in `factory/`, or change `DESIGN.md`, without an explicit order
- commit directly to `construcao` or `main`
- write a color, a font or a size by hand: they come from `DESIGN.md`
